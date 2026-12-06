import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireClinicPermission } from "@/server/authorization/rbac";
import { AppError } from "@/server/errors/app-error";
import { recordClinicAuditEvent } from "@/server/logging/audit";

/**
 * Approved SOAP clinical visit validation schema.
 * Visits are created manually by Dentist / permitted clinical staff (FR-F1).
 */
export const createSoapClinicalVisitSchema = z.object({
  patientId: z.string().uuid(),
  appointmentId: z.string().uuid().optional(),
  treatmentsPerformed: z.array(z.string().trim().min(1)).default([]),
  medicalConditionsSnapshot: z.string().trim().max(1000).optional(),
  allergiesSnapshot: z.string().trim().max(1000).optional(),
  soapSubjective: z.string().trim().min(1, "Subjective notes are required.").max(4000),
  soapObjective: z.string().trim().min(1, "Objective notes are required.").max(4000),
  soapAssessment: z.string().trim().min(1, "Assessment is required.").max(4000),
  soapPlan: z.string().trim().min(1, "Plan is required.").max(4000),
});

export async function listPatientClinicalVisits(
  clinicId: string,
  patientId: string,
) {
  // Enforces RBAC: Receptionists & Platform Admins are blocked.
  const ctx = await requireClinicPermission(clinicId, "clinical_notes:read");
  const supabase = await createSupabaseServerClient();

  const { data, error } = await supabase
    .from("clinical_visits")
    .select(
      "id, clinic_id, appointment_id, patient_id, dentist_membership_id, visit_at, treatments_performed, medical_conditions_snapshot, allergies_snapshot, soap_subjective, soap_objective, soap_assessment, soap_plan, created_at",
    )
    .eq("clinic_id", clinicId)
    .eq("patient_id", patientId)
    .order("visit_at", { ascending: false })
    .limit(100);

  if (error) {
    throw new AppError("INTERNAL_ERROR", "Unable to load clinical visits.");
  }

  await recordClinicAuditEvent(supabase, {
    clinicId,
    actorUserId: ctx.user.id,
    action: "clinical_visits.viewed",
    entityType: "patient",
    entityId: patientId,
    summary: "Viewed patient clinical visit records",
  });

  return data ?? [];
}

export async function createManualClinicalVisit(
  clinicId: string,
  input: unknown,
) {
  const parsed = createSoapClinicalVisitSchema.parse(input);
  const ctx = await requireClinicPermission(clinicId, "clinical_notes:write");
  const supabase = await createSupabaseServerClient();

  const { data: patient, error: patientErr } = await supabase
    .from("patients")
    .select("id")
    .eq("id", parsed.patientId)
    .eq("clinic_id", clinicId)
    .is("deleted_at", null)
    .maybeSingle();

  if (patientErr || !patient) {
    throw new AppError("NOT_FOUND", "Patient not found in this clinic.");
  }

  if (parsed.appointmentId) {
    const { data: appt, error: apptErr } = await supabase
      .from("appointments")
      .select("id")
      .eq("id", parsed.appointmentId)
      .eq("clinic_id", clinicId)
      .eq("patient_id", parsed.patientId)
      .maybeSingle();

    if (apptErr || !appt) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Linked appointment does not match this clinic and patient.",
      );
    }
  }

  const { data, error } = await supabase
    .from("clinical_visits")
    .insert({
      clinic_id: clinicId,
      patient_id: parsed.patientId,
      appointment_id: parsed.appointmentId ?? null,
      dentist_membership_id: ctx.membershipId,
      treatments_performed: parsed.treatmentsPerformed,
      medical_conditions_snapshot: parsed.medicalConditionsSnapshot ?? null,
      allergies_snapshot: parsed.allergiesSnapshot ?? null,
      soap_subjective: parsed.soapSubjective,
      soap_objective: parsed.soapObjective,
      soap_assessment: parsed.soapAssessment,
      soap_plan: parsed.soapPlan,
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new AppError("INTERNAL_ERROR", "Unable to save clinical visit.");
  }

  await recordClinicAuditEvent(supabase, {
    clinicId,
    actorUserId: ctx.user.id,
    action: "clinical_visit.created",
    entityType: "clinical_visit",
    entityId: data.id,
    summary: "Recorded manual SOAP clinical visit",
  });

  return data;
}
