import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { getServerEnv } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { AppError } from "@/server/errors/app-error";
import type { AuthenticatedUser } from "@/server/auth/session";

export const STEP_UP_COOKIE_NAME = "coax_step_up";
export const STEP_UP_TTL_SECONDS = 10 * 60;
const STEP_UP_PURPOSE = "coax:sensitive-step-up:v1";
const MAX_TOKEN_LIFETIME_MS = STEP_UP_TTL_SECONDS * 1000;

export interface StepUpPayload {
  userId: string;
  expiresAt: number;
}

export type AssuranceLevel = "aal1" | "aal2" | "unknown";

export interface SessionAssurance {
  currentLevel: AssuranceLevel;
  nextLevel: AssuranceLevel;
  /** True when the user has a verified MFA factor but has not verified it this session. */
  mfaChallengeRequired: boolean;
}

/**
 * Derives the HMAC key for step-up tokens. Uses STEP_UP_SECRET when set;
 * otherwise a purpose-bound derivation of the server-only service-role key,
 * which is never exposed to the browser.
 */
function getStepUpSecret(): string {
  const env = getServerEnv();
  const explicit = env.STEP_UP_SECRET?.trim();
  if (explicit && explicit.length >= 32) return explicit;
  const fallback = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (fallback && fallback.length >= 32) {
    return createHmac("sha256", fallback).update(STEP_UP_PURPOSE).digest("hex");
  }
  throw new AppError(
    "INTERNAL_ERROR",
    "Sensitive-action verification is not configured.",
  );
}

export function signStepUpToken(payload: StepUpPayload, secret: string): string {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url",
  );
  const signature = createHmac("sha256", secret)
    .update(`${STEP_UP_PURPOSE}.${body}`)
    .digest("base64url");
  return `${body}.${signature}`;
}

export function verifyStepUpToken(params: {
  token: string | undefined | null;
  secret: string;
  expectedUserId: string;
  nowMs?: number;
}): boolean {
  const { token, secret, expectedUserId } = params;
  if (!token) return false;
  const nowMs = params.nowMs ?? Date.now();
  const [body, signature, ...rest] = token.split(".");
  if (!body || !signature || rest.length > 0) return false;

  const expected = createHmac("sha256", secret)
    .update(`${STEP_UP_PURPOSE}.${body}`)
    .digest("base64url");
  const actualBuf = Buffer.from(signature, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");
  if (actualBuf.length !== expectedBuf.length) return false;
  if (!timingSafeEqual(actualBuf, expectedBuf)) return false;

  try {
    const payload = JSON.parse(
      Buffer.from(body, "base64url").toString("utf8"),
    ) as Partial<StepUpPayload>;
    if (payload.userId !== expectedUserId) return false;
    if (typeof payload.expiresAt !== "number") return false;
    if (payload.expiresAt <= nowMs) return false;
    if (payload.expiresAt > nowMs + MAX_TOKEN_LIFETIME_MS + 5000) return false;
    return true;
  } catch {
    return false;
  }
}

export function buildStepUpCookie(userId: string, nowMs = Date.now()) {
  const expiresAt = nowMs + MAX_TOKEN_LIFETIME_MS;
  return {
    name: STEP_UP_COOKIE_NAME,
    value: signStepUpToken({ userId, expiresAt }, getStepUpSecret()),
    options: {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax" as const,
      path: "/",
      maxAge: STEP_UP_TTL_SECONDS,
    },
  };
}

export async function hasValidStepUpCookie(userId: string): Promise<boolean> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(STEP_UP_COOKIE_NAME)?.value;
    return verifyStepUpToken({
      token,
      secret: getStepUpSecret(),
      expectedUserId: userId,
    });
  } catch {
    return false;
  }
}

/**
 * Reads the assurance level (AAL) of the current Supabase session from its
 * JWT. Fails closed to "unknown".
 */
export async function getSessionAssurance(): Promise<SessionAssurance> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } =
      await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (error || !data) {
      return {
        currentLevel: "unknown",
        nextLevel: "unknown",
        mfaChallengeRequired: false,
      };
    }
    const currentLevel: AssuranceLevel =
      data.currentLevel === "aal2"
        ? "aal2"
        : data.currentLevel === "aal1"
          ? "aal1"
          : "unknown";
    const nextLevel: AssuranceLevel =
      data.nextLevel === "aal2"
        ? "aal2"
        : data.nextLevel === "aal1"
          ? "aal1"
          : "unknown";
    return {
      currentLevel,
      nextLevel,
      mfaChallengeRequired: currentLevel !== "aal2" && nextLevel === "aal2",
    };
  } catch {
    return {
      currentLevel: "unknown",
      nextLevel: "unknown",
      mfaChallengeRequired: false,
    };
  }
}

/**
 * Sensitive-action verification: a session satisfies step-up when it is at
 * AAL2 (MFA verified this session) or has a fresh password re-authentication
 * cookie bound to the same user.
 */
export async function requireSensitiveStepUp(
  user: Pick<AuthenticatedUser, "id">,
): Promise<void> {
  const assurance = await getSessionAssurance();
  if (assurance.currentLevel === "aal2") return;
  if (assurance.nextLevel === "aal2") {
    // The user has a verified MFA factor: a password-only step-up must not
    // downgrade the second factor. They must complete the authenticator
    // challenge (AAL2) in Account security.
    throw new AppError(
      "FORBIDDEN",
      "STEP_UP_REQUIRED: Verify with your authenticator app in Account security to continue.",
    );
  }
  if (await hasValidStepUpCookie(user.id)) return;
  throw new AppError(
    "FORBIDDEN",
    "STEP_UP_REQUIRED: Re-enter your password to confirm this sensitive action.",
  );
}

/**
 * Pure MFA evaluation used by login UI and tests.
 */
export function evaluateMfaLogin(params: {
  currentLevel: string | null | undefined;
  nextLevel: string | null | undefined;
  hasVerifiedFactor?: boolean;
}): "ok" | "challenge_required" | "enrollment_required" {
  if (params.currentLevel === "aal2") return "ok";
  if (params.nextLevel === "aal2") return "challenge_required";
  if (params.hasVerifiedFactor) return "enrollment_required";
  return "ok";
}
