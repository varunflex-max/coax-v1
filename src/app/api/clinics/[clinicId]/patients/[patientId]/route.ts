import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validation/common";
import { requireClinicPermission } from "@/server/authorization/rbac";
import { updateClinicPatient } from "@/modules/patients/service";
import { AppError, toErrorResponse } from "@/server/errors/app-error";
import { recordClinicAuditEvent } from "@/server/logging/audit";
import { assertSameOrigin } from "@/server/http/request";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ clinicId: string; patientId: string }> },
) {
  try {
    const { clinicId, patientId } = await context.params;
    uuidSchema.parse(clinicId);
    uuidSchema.parse(patientId);
    const ctx = await requireClinicPermission(clinicId, "patients:read");
    const supabase = await createSupabaseServerClient();

    const [{ data: patient, error: patErr }, { data: appointments }] =
      await Promise.all([
        supabase
          .from("patients")
          .select(
            "id, clinic_id, full_name, email, phone, date_of_birth, address, emergency_contact, medical_conditions, allergies, created_at, updated_at",
          )
          .eq("id", patientId)
          .eq("clinic_id", clinicId)
          .is("deleted_at", null)
          .maybeSingle(),
        supabase
          .from("appointments")
          .select(
            "id, starts_at, ends_at, status, booking_type, treatments(name), clinic_memberships(id, profiles(full_name))",
          )
          .eq("clinic_id", clinicId)
          .eq("patient_id", patientId)
          .order("starts_at", { ascending: false })
          .limit(100),
      ]);

    if (patErr || !patient) {
      throw new AppError("NOT_FOUND", "Patient not found in this clinic.");
    }

    await recordClinicAuditEvent(supabase, {
      clinicId,
      actorUserId: ctx.user.id,
      action: "patient.viewed",
      entityType: "patient",
      entityId: patientId,
      summary: "Viewed clinic patient profile",
    });

    return NextResponse.json({
      ok: true,
      data: {
        patient,
        appointments: appointments ?? [],
      },
    });
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/clinics/[clinicId]/patients/[patientId]",
      method: "GET",
    });
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ clinicId: string; patientId: string }> },
) {
  try {
    assertSameOrigin(request);
    const { clinicId, patientId } = await context.params;
    uuidSchema.parse(clinicId);
    uuidSchema.parse(patientId);
    const body = await request.json();
    const patient = await updateClinicPatient(clinicId, patientId, body);
    return NextResponse.json({
      ok: true,
      data: {
        patient,
        updatedAt:
          (patient.updated_at as string | undefined) ??
          (patient.created_at as string),
      },
    });
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/clinics/[clinicId]/patients/[patientId]",
      method: "PATCH",
    });
  }
}
