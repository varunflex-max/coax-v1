import { NextRequest, NextResponse } from "next/server";
import { unwrapRelation } from "@/lib/supabase/relations";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import {
  hashRegistrationCode,
  redeemStaffRegistrationCode,
  redeemStaffCodeSchema,
} from "@/modules/staff/service";
import { ensureTermsAccepted } from "@/modules/legal/service";
import { requireVerifiedUser } from "@/server/auth/session";
import { AppError, toErrorResponse } from "@/server/errors/app-error";
import {
  assertSameOrigin,
  getClientIp,
  hashIpForAudit,
} from "@/server/http/request";
import { checkRateLimit } from "@/server/rate-limit/limiter";

export async function GET(request: NextRequest) {
  try {
    // Rate limiting MUST run first in ALL code paths (no bypass)
    const ip = getClientIp(request);
    await checkRateLimit(`staff-verify:${ip}`, 20, 60_000);

    const rawCode = request.nextUrl.searchParams.get("code") ?? "";
    const parsed = redeemStaffCodeSchema.parse({ code: rawCode });
    const codeHash = hashRegistrationCode(parsed.code);

    const admin = createSupabaseAdminClient();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const adminAny = admin as any;
    const { data: invite, error } = await adminAny
      .from("staff_registration_codes")
      .select("id, bound_role, expires_at, clinics!inner(id, name, slug, status, deleted_at)")
      .eq("code_hash", codeHash)
      .eq("clinics.status", "active")
      .is("clinics.deleted_at", null)
      .is("used_at", null)
      .is("revoked_at", null)
      .maybeSingle();

    // Treat any database error or missing invite as "code not found"
    if (error || !invite) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "NOT_FOUND",
            message:
              "This registration code is invalid, expired, or already used. Ask your Clinic Owner or Manager for a new code.",
          },
        },
        { status: 404 },
      );
    }

    if (new Date(invite.expires_at).getTime() <= Date.now()) {
      throw new AppError("FORBIDDEN", "This registration code has expired.");
    }

    const clinic = unwrapRelation(invite.clinics);

    return NextResponse.json({
      ok: true,
      data: {
        clinicId: clinic?.id,
        clinicName: clinic?.name ?? "Dental Clinic",
        clinicSlug: clinic?.slug ?? "",
        boundRole: invite.bound_role,
      },
    });
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/onboarding/staff",
      method: "GET",
    });
  }
}

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const ip = getClientIp(request);
    await checkRateLimit(`staff-redeem-ip:${ip}`, 20, 60_000);
    let body: { acceptTerms?: unknown } & Record<string, unknown>;
    try {
      body = await request.json();
    } catch {
      throw new AppError("VALIDATION_ERROR", "Malformed JSON request body.");
    }
    const user = await requireVerifiedUser();
    const admin = createSupabaseAdminClient();
    await ensureTermsAccepted({
      supabase: admin,
      userId: user.id,
      acceptedNow: body?.acceptTerms === true,
      context: "staff_onboarding",
      ipHash: hashIpForAudit(ip),
    });
    const membership = await redeemStaffRegistrationCode(body);
    return NextResponse.json({ ok: true, data: membership }, { status: 200 });
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/onboarding/staff",
      method: "POST",
    });
  }
}
