import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";
import { requireVerifiedUser } from "@/server/auth/session";
import {
  STEP_UP_TTL_SECONDS,
  buildStepUpCookie,
  getSessionAssurance,
  hasValidStepUpCookie,
} from "@/server/auth/step-up";
// getSessionAssurance is used below to block password-only step-up when a
// verified MFA factor requires AAL2.
import { AppError, toErrorResponse } from "@/server/errors/app-error";
import {
  assertSameOrigin,
  getClientIp,
  hashIpForAudit,
} from "@/server/http/request";
import { recordAccountSecurityEvent } from "@/server/logging/audit";
import { checkRateLimit } from "@/server/rate-limit/limiter";

const stepUpSchema = z.object({
  password: z.string().min(1).max(200),
});

export async function GET() {
  try {
    const user = await requireVerifiedUser();
    const [valid, assurance] = await Promise.all([
      hasValidStepUpCookie(user.id),
      getSessionAssurance(),
    ]);
    return NextResponse.json(
      { ok: true, data: { valid, assurance } },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/auth/step-up",
      method: "GET",
    });
  }
}

/**
 * Password re-authentication for sensitive actions. On success sets a
 * short-lived (10 minute) httpOnly HMAC-signed step-up cookie bound to the
 * authenticated user id.
 */
export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const ip = getClientIp(request);
    await checkRateLimit(`step-up:ip:${ip}`, 15, 60_000);

    const user = await requireVerifiedUser();
    await checkRateLimit(`step-up:user:${user.id}`, 5, 5 * 60_000);

    const assurance = await getSessionAssurance();
    if (assurance.currentLevel === "aal2") {
      return NextResponse.json(
        {
          ok: true,
          data: { valid: true, expiresInSeconds: 0, assurance: "aal2" },
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    if (assurance.nextLevel === "aal2") {
      throw new AppError(
        "FORBIDDEN",
        "Multi-factor verification required. Complete authenticator verification in Account security.",
      );
    }

    const body = await request.json();
    const parsed = stepUpSchema.parse(body);

    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: parsed.password,
    });

    if (error) {
      try {
        const admin = createSupabaseAdminClient();
        await recordAccountSecurityEvent(admin, {
          userId: user.id,
          eventType: "step_up.failed",
          metadata: { ipHash: hashIpForAudit(ip) },
        });
      } catch {
        // Audit failure must not change the user-facing error.
      }
      throw new AppError(
        "UNAUTHORIZED",
        "Incorrect password. Please try again.",
      );
    }

    try {
      const admin = createSupabaseAdminClient();
      await recordAccountSecurityEvent(admin, {
        userId: user.id,
        eventType: "step_up.granted",
        metadata: { ipHash: hashIpForAudit(ip) },
      });
    } catch {
      // Non-fatal.
    }

    const cookie = buildStepUpCookie(user.id);
    const response = NextResponse.json(
      {
        ok: true,
        data: { valid: true, expiresInSeconds: STEP_UP_TTL_SECONDS },
      },
      { headers: { "Cache-Control": "no-store" } },
    );
    response.cookies.set(cookie.name, cookie.value, cookie.options);
    return response;
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/auth/step-up",
      method: "POST",
    });
  }
}
