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

export type { PaginatedResponse, PaginationParams };

export const upsertPatientSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().email().optional().or(z.literal("")),
  phone: z.string().trim().min(6).max(40),
  // Empty string means "not provided"; otherwise the value must be a plain
  // YYYY-MM-DD date, because the column is a PostgreSQL DATE.
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date of birth must be YYYY-MM-DD.")
    .optional()
    .or(z.literal("")),
  address: z.string().trim().max(240).optional(),
  emergencyContact: z.string().trim().max(160).optional(),
  medicalConditions: z.string().trim().max(1000).optional(),
  allergies: z.string().trim().max(1000).optional(),
});

export const updatePatientDraftSchema = upsertPatientSchema.partial().extend({
  draftId: z.string().uuid().optional(),
  baseUpdatedAt: z.string().nullable().optional(),
});

export { OptimisticConflictError };

// Best-effort per-isolate replay cache for draftId retries (non-persistent across Workers isolates).
const appliedPatientDrafts = new Map<string, Record<string, unknown>>();

function cachePatientDraft(key: string, value: Record<string, unknown>) {
  if (appliedPatientDrafts.size >= 500) {
    const oldest = appliedPatientDrafts.keys().next().value;
    if (oldest !== undefined) appliedPatientDrafts.delete(oldest);
  }
  appliedPatientDrafts.set(key, value);
}

interface ClinicPatientRow {
  id: string;
  clinic_id: string;
  full_name: string;
  email: string | null;
  phone: string;
  date_of_birth: string | null;
  medical_conditions: string | null;
  allergies: string | null;
  created_at: string;
}

export async function listClinicPatients(
  clinicId: string,
  search?: string,
  pagination?: PaginationParams
): Promise<PaginatedResponse<ClinicPatientRow>> {
  await requireClinicPermission(clinicId, "patients:read");
  const supabase = await createSupabaseServerClient();

  const { limit, offset } = normalizePagination(pagination);

  let query = supabase
    .from("patients")
    .select(
      "id, clinic_id, full_name, email, phone, date_of_birth, medical_conditions, allergies, created_at",
      { count: "exact" }
    )
    .eq("clinic_id", clinicId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);

  if (search && search.trim()) {
    const sanitized = search.trim().replace(/[,()*"]/g, "");
    if (sanitized) {
      const term = `%${sanitized}%`;
      query = query.or(`full_name.ilike.${term},phone.ilike.${term},email.ilike.${term}`);
    }
  }

  const { data, error, count } = await query;
  if (error) {
    throw new AppError("INTERNAL_ERROR", "Unable to load clinic patients.");
  }

  const total = count ?? 0;
  return buildPaginatedResponse(data ?? [], { limit, offset, total });
}

export async function createClinicPatient(clinicId: string, input: unknown) {
  const parsed = upsertPatientSchema.parse(input);
  const ctx = await requireClinicPermission(clinicId, "patients:write");
  const supabase = await createSupabaseServerClient();

  const { data, error } = await supabase
    .from("patients")
    .insert({
      clinic_id: clinicId,
      full_name: parsed.fullName,
      email: parsed.email ? parsed.email.toLowerCase() : null,
      phone: parsed.phone,
      date_of_birth: parsed.dateOfBirth || null,
      address: parsed.address || null,
      emergency_contact: parsed.emergencyContact || null,
      medical_conditions: parsed.medicalConditions || null,
      allergies: parsed.allergies || null,
    })
    .select("*")
    .single();

  if (error?.code === "23505") {
    // Unique partial index on (clinic_id, lower(email)) — migration 0006.
    throw new AppError(
      "CONFLICT",
      "A patient with this email already exists in this clinic.",
    );
  }

  if (error || !data) {
    throw new AppError("INTERNAL_ERROR", "Unable to create patient.");
  }

  await recordClinicAuditEvent({
    clinicId,
    actorUserId: ctx.user.id,
    action: "patient.created",
    entityType: "patient",
    entityId: data.id,
    summary: `Created patient record for ${parsed.fullName}`,
  });

  return data;
}

export async function updateClinicPatient(
  clinicId: string,
  patientId: string,
  input: unknown,
) {
  const parsed = updatePatientDraftSchema.parse(input);
  const ctx = await requireClinicPermission(clinicId, "patients:write");

  if (parsed.draftId) {
    const cached = appliedPatientDrafts.get(
      `${clinicId}:${patientId}:${parsed.draftId}`,
    );
    if (cached) return cached;
  }

  const supabase = await createSupabaseServerClient();
  const { data: existing, error: fetchErr } = await supabase
    .from("patients")
    .select("*")
    .eq("id", patientId)
    .eq("clinic_id", clinicId)
    .is("deleted_at", null)
    .maybeSingle();

  if (fetchErr || !existing) {
    throw new AppError("NOT_FOUND", "Patient not found in this clinic.");
  }

  const currentUpdatedAt =
    (existing.updated_at as string | undefined) ??
    (existing.created_at as string);
  if (parsed.baseUpdatedAt && parsed.baseUpdatedAt !== currentUpdatedAt) {
    throw new OptimisticConflictError(
      "Patient record was modified on the server while you were offline.",
      currentUpdatedAt,
      existing as Record<string, unknown>,
    );
  }

  const patch: Record<string, unknown> = {};
  if (parsed.fullName !== undefined) patch.full_name = parsed.fullName;
  if (parsed.email !== undefined) {
    patch.email = parsed.email ? parsed.email.toLowerCase() : null;
  }
  if (parsed.phone !== undefined) patch.phone = parsed.phone;
  if (parsed.dateOfBirth !== undefined) {
    patch.date_of_birth = parsed.dateOfBirth || null;
  }
  if (parsed.address !== undefined) patch.address = parsed.address || null;
  if (parsed.emergencyContact !== undefined) {
    patch.emergency_contact = parsed.emergencyContact || null;
  }
  if (parsed.medicalConditions !== undefined) {
    patch.medical_conditions = parsed.medicalConditions || null;
  }
  if (parsed.allergies !== undefined) patch.allergies = parsed.allergies || null;

  let updateQuery = supabase
    .from("patients")
    .update(patch)
    .eq("id", patientId)
    .eq("clinic_id", clinicId)
    .is("deleted_at", null);

  if (parsed.baseUpdatedAt) {
    updateQuery = updateQuery.eq("updated_at", currentUpdatedAt);
  }

  const { data: updated, error: updateErr } = await updateQuery
    .select("*")
    .maybeSingle();

  if (updateErr?.code === "23505") {
    throw new AppError(
      "CONFLICT",
      "A patient with this email already exists in this clinic.",
    );
  }

  if (updateErr) {
    throw new AppError("INTERNAL_ERROR", "Unable to update patient.");
  }

  if (!updated) {
    const { data: latest } = await supabase
      .from("patients")
      .select("*")
      .eq("id", patientId)
      .eq("clinic_id", clinicId)
      .is("deleted_at", null)
      .maybeSingle();
    if (!latest) {
      throw new AppError("NOT_FOUND", "Patient not found in this clinic.");
    }
    throw new OptimisticConflictError(
      "Patient record was modified on the server while you were offline.",
      ((latest.updated_at as string | undefined) ?? currentUpdatedAt),
      latest as Record<string, unknown>,
    );
  }

  if (parsed.draftId) {
    cachePatientDraft(
      `${clinicId}:${patientId}:${parsed.draftId}`,
      updated as Record<string, unknown>,
    );
  }

  await recordClinicAuditEvent({
    clinicId,
    actorUserId: ctx.user.id,
    action: "patient.updated",
    entityType: "patient",
    entityId: patientId,
    summary: "Updated patient profile",
  });

  return updated;
}

export async function getClinicPatientWithAppointments(
  clinicId: string,
  patientId: string,
) {
  const ctx = await requireClinicPermission(clinicId, "patients:read");
  const supabase = await createSupabaseServerClient();

  const { data: patient, error: patientErr } = await supabase
    .from("patients")
    .select("*")
    .eq("id", patientId)
    .eq("clinic_id", clinicId)
    .is("deleted_at", null)
    .maybeSingle();

  if (patientErr) {
    throw new AppError("INTERNAL_ERROR", "Unable to load patient.");
  }

  if (!patient) {
    throw new AppError("NOT_FOUND", "Patient not found in this clinic.");
  }

  const { data: appointments, error: apptErr } = await supabase
    .from("appointments")
    .select("id, starts_at, status, treatments(name), patient_notes")
    .eq("patient_id", patientId)
    .eq("clinic_id", clinicId)
    .order("starts_at", { ascending: false });

  if (apptErr) {
    throw new AppError("INTERNAL_ERROR", "Unable to load appointments.");
  }

  await recordClinicAuditEvent({
    clinicId,
    actorUserId: ctx.user.id,
    action: "patient.viewed",
    entityType: "patient",
    entityId: patientId,
    summary: `Viewed patient record for ${patient.full_name}`,
  });

  return { patient, appointments: appointments ?? [] };
}
