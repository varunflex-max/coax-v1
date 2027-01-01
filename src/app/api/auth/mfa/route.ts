import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";
import { requireVerifiedUser } from "@/server/auth/session";
import {
  getSessionAssurance,
  hasValidStepUpCookie,
  requireSensitiveStepUp,
} from "@/server/auth/step-up";
import { AppError, toErrorResponse } from "@/server/errors/app-error";
import { assertSameOrigin, getClientIp } from "@/server/http/request";
import { recordAccountSecurityEvent } from "@/server/logging/audit";
import { checkRateLimit } from "@/server/rate-limit/limiter";
import { sendTransactionalEmail } from "@/lib/resend/client";

const mfaActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("enroll"),
    friendlyName: z.string().trim().min(1).max(50).optional(),
  }),
  z.object({
    action: z.literal("verify"),
    factorId: z.string().min(8).max(64),
    code: z.string().trim().regex(/^\d{6,8}$/, "Enter the 6-digit authenticator code."),
  }),
  z.object({
    action: z.literal("unenroll"),
    factorId: z.string().min(8).max(64),
  }),
]);

export async function GET() {
  try {
    const user = await requireVerifiedUser();
    const supabase = await createSupabaseServerClient();
    const [{ data, error }, assurance, stepUpValid] = await Promise.all([
      supabase.auth.mfa.listFactors(),
      getSessionAssurance(),
      hasValidStepUpCookie(user.id),
    ]);
    if (error) {
      throw new AppError("INTERNAL_ERROR", "Unable to load MFA factors.");
    }
    const factors = (data?.all ?? []).map((factor) => ({
      id: factor.id,
      factorType: factor.factor_type,
      friendlyName: factor.friendly_name ?? null,
      status: factor.status,
    }));
    return NextResponse.json(
      { ok: true, data: { factors, assurance, stepUpValid } },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/auth/mfa",
      method: "GET",
    });
  }
}

/**
 * Server-side Supabase Auth TOTP MFA lifecycle. Enroll returns the TOTP
 * secret/QR once for the authenticated user; verify promotes the session to
 * aal2; unenroll requires fresh step-up verification.
 *
 * Step-up is required for ALL mutating actions (enroll, verify, unenroll) per M-11.
 * Email alert is sent on successful factor verification (enrollment completion).
 */
export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const ip = getClientIp(request);
    await checkRateLimit(`mfa:ip:${ip}`, 30, 60_000);

    const user = await requireVerifiedUser();
    await requireSensitiveStepUp(user);
    await checkRateLimit(`mfa:user:${user.id}`, 15, 60_000);

    const body = await request.json();
    const parsed = mfaActionSchema.parse(body);
    const supabase = await createSupabaseServerClient();

    if (parsed.action === "enroll") {
      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: parsed.friendlyName ?? "COAX authenticator",
      });
      if (error || !data) {
        throw new AppError("INTERNAL_ERROR", "Unable to start MFA enrollment.");
      }
      const totp = (data as { totp?: { qr_code: string; secret: string; uri: string } })
        .totp;
      if (!totp) {
        throw new AppError("INTERNAL_ERROR", "Unable to start MFA enrollment.");
      }
      return NextResponse.json(
        {
          ok: true,
          data: {
            factorId: data.id,
            qrCode: totp.qr_code,
            secret: totp.secret,
            uri: totp.uri,
          },
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    if (parsed.action === "verify") {
      const { data, error } = await supabase.auth.mfa.challengeAndVerify({
        factorId: parsed.factorId,
        code: parsed.code,
      });
      if (error || !data) {
        throw new AppError(
          "UNAUTHORIZED",
          "Invalid or expired authenticator code.",
        );
      }
      try {
        const admin = createSupabaseAdminClient();
        await recordAccountSecurityEvent(admin, {
          userId: user.id,
          eventType: "mfa.enrolled",
          metadata: { factorId: parsed.factorId },
        });
      } catch {
        // Non-fatal.
      }

      // M-11: Send email alert on successful MFA factor verification (enrollment complete)
      try {
        await sendTransactionalEmail({
          to: user.email,
          subject: "New authenticator app added to your COAX account",
          html: `
            <p>Hello,</p>
            <p>A new authenticator app (TOTP) has been successfully verified and added to your COAX account.</p>
            <p>If you did not make this change, please contact support immediately and secure your account.</p>
            <p>— The COAX Security Team</p>
          `,
          text: `Hello,\n\nA new authenticator app (TOTP) has been successfully verified and added to your COAX account.\n\nIf you did not make this change, please contact support immediately and secure your account.\n\n— The COAX Security Team`,
        });
      } catch {
        // Non-fatal: email delivery failure must not break the verification flow.
      }

      return NextResponse.json(
        { ok: true, data: { verified: true, assurance: "aal2" } },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    const { error } = await supabase.auth.mfa.unenroll({
      factorId: parsed.factorId,
    });
    if (error) {
      throw new AppError("INTERNAL_ERROR", "Unable to remove MFA factor.");
    }
    try {
      const admin = createSupabaseAdminClient();
      await recordAccountSecurityEvent(admin, {
        userId: user.id,
        eventType: "mfa.unenrolled",
        metadata: { factorId: parsed.factorId },
      });
    } catch {
      // Non-fatal.
    }
    return NextResponse.json(
      { ok: true, data: { unenrolled: true } },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/auth/mfa",
      method: "POST",
    });
  }
}
