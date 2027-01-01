import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validation/common";
import {
  generateStaffRegistrationCode,
  revokeStaffRegistrationCode,
} from "@/modules/staff/service";
import { requireClinicPermission } from "@/server/authorization/rbac";
import { assertSameOrigin } from "@/server/http/request";
import { AppError, toErrorResponse } from "@/server/errors/app-error";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ clinicId: string }> },
) {
  try {
    const { clinicId } = await context.params;
    uuidSchema.parse(clinicId);
    await requireClinicPermission(clinicId, "staff:manage");
    const supabase = await createSupabaseServerClient();

    const [
      { data: staffMembers, error: staffError },
      { data: inviteCodes, error: inviteError },
    ] = await Promise.all([
      supabase
        .from("clinic_memberships")
        .select("id, roles, status, display_title, profiles!inner(full_name, email)")
        .eq("clinic_id", clinicId)
        .order("created_at", { ascending: true }),
      supabase
        .from("staff_registration_codes")
        .select("id, bound_role, invited_email, expires_at, used_at, revoked_at, created_at")
        .eq("clinic_id", clinicId)
        .order("created_at", { ascending: false })
        .limit(50),
    ]);

    if (staffError || inviteError) {
      throw new AppError("INTERNAL_ERROR", "Unable to load clinic staff.");
    }

    return NextResponse.json({
      ok: true,
      data: {
        staffMembers: staffMembers ?? [],
        inviteCodes: inviteCodes ?? [],
      },
    });
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/clinics/[clinicId]/staff",
      method: "GET",
    });
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ clinicId: string }> },
) {
  try {
    assertSameOrigin(request);
    const { clinicId } = await context.params;
    uuidSchema.parse(clinicId);
    const body = await request.json();
    const created = await generateStaffRegistrationCode(clinicId, body);
    return NextResponse.json({ ok: true, data: created }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/clinics/[clinicId]/staff",
      method: "POST",
    });
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ clinicId: string }> },
) {
  try {
    assertSameOrigin(request);
    const { clinicId } = await context.params;
    uuidSchema.parse(clinicId);
    const codeId = uuidSchema.parse(request.nextUrl.searchParams.get("codeId"));
    await revokeStaffRegistrationCode(clinicId, codeId);
    return NextResponse.json({ ok: true, data: { revoked: true } });
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/clinics/[clinicId]/staff",
      method: "DELETE",
    });
  }
}
