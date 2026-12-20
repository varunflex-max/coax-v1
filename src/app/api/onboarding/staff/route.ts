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
    const ip = getClientIp(request);
    await checkRateLimit(`staff-verify:${ip}`, 20, 60_000);
    const rawCode = request.nextUrl.searchParams.get("code") ?? "";
    const parsed = redeemStaffCodeSchema.parse({ code: rawCode });
    const codeHash = hashRegistrationCode(parsed.code);
    const admin = createSupabaseAdminClient();

    const { data: invite, error } = await admin
      .from("staff_registration_codes")
      .select("id, bound_role, expires_at, clinics!inner(id, name, slug)")
      .eq("code_hash", codeHash)
      .is("used_at", null)
      .is("revoked_at", null)
      .maybeSingle();

    if (error || !invite) {
      throw new AppError(
        "NOT_FOUND",
        "This registration code is invalid, expired, or already used. Ask your Clinic Owner or Manager for a new code.",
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
    const body = await request.json();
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
