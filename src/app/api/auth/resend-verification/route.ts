import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";
import { requireAuthenticatedUser } from "@/server/auth/session";
import { AppError, toErrorResponse } from "@/server/errors/app-error";
import { assertSameOrigin, getClientIp } from "@/server/http/request";
import { recordAccountSecurityEvent } from "@/server/logging/audit";
import { checkRateLimit } from "@/server/rate-limit/limiter";

/**
 * Resends the Supabase Auth signup confirmation email for an authenticated but
 * unconfirmed account. Rate limited per IP and per user.
 */
export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const ip = getClientIp(request);
    await checkRateLimit(`resend-verify:ip:${ip}`, 10, 60_000);

    const user = await requireAuthenticatedUser();
    await checkRateLimit(`resend-verify:user:${user.id}`, 3, 10 * 60_000);

    if (user.emailConfirmed) {
      throw new AppError("VALIDATION_ERROR", "Email address is already verified.");
    }

    const supabase = await createSupabaseServerClient();
    const redirectTo = new URL(
      "/api/auth/callback?next=/onboarding/owner",
      request.nextUrl.origin,
    ).toString();
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: user.email,
      options: { emailRedirectTo: redirectTo },
    });

    if (error) {
      throw new AppError(
        "INTERNAL_ERROR",
        "Unable to resend the verification email. Please try again later.",
      );
    }

    try {
      const admin = createSupabaseAdminClient();
      await recordAccountSecurityEvent(admin, {
        userId: user.id,
        eventType: "email.verification_resent",
      });
    } catch {
      // Non-fatal.
    }

    return NextResponse.json(
      { ok: true, data: { sent: true } },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/auth/resend-verification",
      method: "POST",
    });
  }
}
