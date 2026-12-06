import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validation/common";
import { requireClinicPermission } from "@/server/authorization/rbac";
import { AppError, toErrorResponse } from "@/server/errors/app-error";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ clinicId: string }> },
) {
  try {
    const { clinicId } = await context.params;
    uuidSchema.parse(clinicId);
    await requireClinicPermission(clinicId, "appointments:read");
    const supabase = await createSupabaseServerClient();

    const [{ data: appointments, error }, { data: dentists }] = await Promise.all([
      supabase
        .from("appointments")
        .select(
          "id, patient_id, treatment_id, dentist_membership_id, booking_type, starts_at, ends_at, status, patient_notes, cancellation_reason, patients(full_name), treatments(name), clinic_memberships(id, profiles(full_name))",
        )
        .eq("clinic_id", clinicId)
        .order("starts_at", { ascending: false })
        .limit(100),
      supabase
        .from("clinic_memberships")
        .select("id, profiles!inner(full_name)")
        .eq("clinic_id", clinicId)
        .eq("status", "active")
        .contains("roles", ["dentist"]),
    ]);

    if (error) {
      throw new AppError("INTERNAL_ERROR", "Unable to load clinic appointments.");
    }

    return NextResponse.json({
      ok: true,
      data: {
        appointments: appointments ?? [],
        dentists: dentists ?? [],
      },
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
