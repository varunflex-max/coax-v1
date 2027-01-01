import { z } from "zod";
import {
  buildPaginatedResponse,
  normalizePagination,
  type PaginatedResponse,
  type PaginationParams,
} from "@/lib/pagination";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireClinicPermission } from "@/server/authorization/rbac";
import { AppError, OptimisticConflictError } from "@/server/errors/app-error";
import { recordClinicAuditEvent } from "@/server/logging/audit";

interface ClinicalVisitData {
  id: string;
  clinic_id: string;
  appointment_id: string | null;
  patient_id: string;
  dentist_membership_id: string;
  visit_at: string;
  treatments_performed: string[];
  medical_conditions_snapshot: string | null;
  allergies_snapshot: string | null;
  soap_subjective: string;
  soap_objective: string;
  soap_assessment: string;
  soap_plan: string;
  created_at: string;
  updated_at?: string;
}

// Draft idempotency for createManualClinicalVisit is backed by the unique
// partial index public.idx_clinical_visits_clinic_draft_id (migration 0012),
// which persists across Cloudflare Workers isolates and restarts.

/**
 * Approved SOAP clinical visit validation schema.
 * Visits are created manually by Dentist / permitted clinical staff (FR-F1).
 */
export const createSoapClinicalVisitSchema = z.object({
  draftId: z.string().uuid().optional(),
  patientId: z.string().uuid(),
  appointmentId: z.string().uuid().optional(),
  // Bounded: the zod advisory (GHSA-mrhx-c7xc-m3w5) amplifies memory use when
  // validating huge collections, so attacker-controlled arrays get hard caps.
  treatmentsPerformed: z.array(z.string().trim().min(1)).max(50).default([]),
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
  pagination?: PaginationParams,
): Promise<PaginatedResponse<ClinicalVisitData>> {
  // Enforces RBAC: Receptionists & Platform Admins are blocked.
  const ctx = await requireClinicPermission(clinicId, "clinical_notes:read");
  const supabase = await createSupabaseServerClient();

  const { data: patient, error: patientErr } = await supabase
    .from("patients")
    .select("id")
    .eq("id", patientId)
    .eq("clinic_id", clinicId)
    .is("deleted_at", null)
    .maybeSingle();

  if (patientErr) {
    throw new AppError("INTERNAL_ERROR", "Unable to verify patient record.");
  }

  if (!patient) {
    throw new AppError("NOT_FOUND", "Patient not found in this clinic.");
  }

  const { limit, offset } = normalizePagination(pagination);

  const { data, error, count } = await supabase
    .from("clinical_visits")
    .select(
      "id, clinic_id, appointment_id, patient_id, dentist_membership_id, visit_at, treatments_performed, medical_conditions_snapshot, allergies_snapshot, soap_subjective, soap_objective, soap_assessment, soap_plan, created_at, updated_at",
      { count: "exact" }
    )
    .eq("clinic_id", clinicId)
    .eq("patient_id", patientId)
    .order("visit_at", { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) {
    throw new AppError("INTERNAL_ERROR", "Unable to load clinical visits.");
  }

  const total = count ?? 0;

  await recordClinicAuditEvent({
    clinicId,
    actorUserId: ctx.user.id,
    action: "clinical_visits.viewed",
    entityType: "patient",
    entityId: patientId,
    summary: "Viewed patient clinical visit records",
  });

  return buildPaginatedResponse(data ?? [], { limit, offset, total });
}

export async function createManualClinicalVisit(
  clinicId: string,
  input: unknown,
) {
  const parsed = createSoapClinicalVisitSchema.parse(input);
  const ctx = await requireClinicPermission(clinicId, "clinical_notes:write");

  const supabase = await createSupabaseServerClient();

  if (parsed.draftId) {
    const { data: existingDraft } = await supabase
      .from("clinical_visits")
      .select("*")
      .eq("clinic_id", clinicId)
      .eq("draft_id", parsed.draftId)
      .maybeSingle();
    if (existingDraft) return existingDraft;
  }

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
      draft_id: parsed.draftId ?? null,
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
    if (error?.code === "23505" && parsed.draftId) {
      const { data: raced } = await supabase
        .from("clinical_visits")
        .select("*")
        .eq("clinic_id", clinicId)
        .eq("draft_id", parsed.draftId)
        .maybeSingle();
      if (raced) return raced;
    }
    throw new AppError("INTERNAL_ERROR", "Unable to save clinical visit.");
  }

  await recordClinicAuditEvent({
    clinicId,
    actorUserId: ctx.user.id,
    action: "clinical_visit.created",
    entityType: "clinical_visit",
    entityId: data.id,
    summary: "Recorded manual SOAP clinical visit",
  });

  return data;
}

export const updateSoapClinicalVisitSchema = z.object({
  visitId: z.string().uuid(),
  draftId: z.string().uuid().optional(),
  baseUpdatedAt: z.string().nullable().optional(),
  // Bounded for the same reason as the create schema (GHSA-mrhx-c7xc-m3w5).
  treatmentsPerformed: z.array(z.string().trim().min(1)).max(50).optional(),
  soapSubjective: z.string().trim().min(1).max(4000).optional(),
  soapObjective: z.string().trim().min(1).max(4000).optional(),
  soapAssessment: z.string().trim().min(1).max(4000).optional(),
  soapPlan: z.string().trim().min(1).max(4000).optional(),
});

export async function updateManualClinicalVisit(
  clinicId: string,
  input: unknown,
) {
  const parsed = updateSoapClinicalVisitSchema.parse(input);
  const ctx = await requireClinicPermission(clinicId, "clinical_notes:write");
  const canUpdateVisit = ctx.roles.some(
    (r) => r === "owner" || r === "manager" || r === "dentist",
  );
  if (!canUpdateVisit) {
    throw new AppError(
      "FORBIDDEN",
      "Only clinic owners, managers, or dentists can edit existing clinical visits.",
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data: existing, error: fetchErr } = await supabase
    .from("clinical_visits")
    .select("*")
    .eq("id", parsed.visitId)
    .eq("clinic_id", clinicId)
    .maybeSingle();

  if (fetchErr || !existing) {
    throw new AppError("NOT_FOUND", "Clinical visit not found in this clinic.");
  }

  const { data: patient, error: patientErr } = await supabase
    .from("patients")
    .select("id")
    .eq("id", existing.patient_id)
    .eq("clinic_id", clinicId)
    .is("deleted_at", null)
    .maybeSingle();

  if (patientErr) {
    throw new AppError("INTERNAL_ERROR", "Unable to verify patient record.");
  }

  if (!patient) {
    throw new AppError("NOT_FOUND", "Patient not found in this clinic.");
  }

  const currentUpdatedAt =
    (existing.updated_at as string | undefined) ??
    (existing.created_at as string);
  if (parsed.baseUpdatedAt && parsed.baseUpdatedAt !== currentUpdatedAt) {
    throw new OptimisticConflictError(
      "Clinical visit was modified on the server while you were offline.",
      currentUpdatedAt,
      existing as Record<string, unknown>,
    );
  }

  const patch: Record<string, unknown> = {};
  if (parsed.treatmentsPerformed !== undefined) {
    patch.treatments_performed = parsed.treatmentsPerformed;
  }
  if (parsed.soapSubjective !== undefined) {
    patch.soap_subjective = parsed.soapSubjective;
  }
  if (parsed.soapObjective !== undefined) {
    patch.soap_objective = parsed.soapObjective;
  }
  if (parsed.soapAssessment !== undefined) {
    patch.soap_assessment = parsed.soapAssessment;
  }
  if (parsed.soapPlan !== undefined) {
    patch.soap_plan = parsed.soapPlan;
  }

  let updateQuery = supabase
    .from("clinical_visits")
    .update(patch)
    .eq("id", parsed.visitId)
    .eq("clinic_id", clinicId);

  if (parsed.baseUpdatedAt) {
    updateQuery = updateQuery.eq("updated_at", currentUpdatedAt);
  }

  const { data: updated, error: updateErr } = await updateQuery
    .select("*")
    .maybeSingle();

  if (updateErr) {
    throw new AppError("INTERNAL_ERROR", "Unable to update clinical visit.");
  }

  if (!updated) {
    const { data: latest } = await supabase
      .from("clinical_visits")
      .select("*")
      .eq("id", parsed.visitId)
      .eq("clinic_id", clinicId)
      .maybeSingle();
    throw new OptimisticConflictError(
      "Clinical visit was modified on the server while you were offline.",
      ((latest?.updated_at as string | undefined) ?? currentUpdatedAt),
      (latest as Record<string, unknown>) ?? (existing as Record<string, unknown>),
    );
  }

  await recordClinicAuditEvent({
    clinicId,
    actorUserId: ctx.user.id,
    action: "clinical_visit.updated",
    entityType: "clinical_visit",
    entityId: parsed.visitId,
    summary: "Updated manual SOAP clinical visit",
  });

  return updated;
}
