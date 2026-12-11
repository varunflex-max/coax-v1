import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireClinicPermission } from "@/server/authorization/rbac";
import { AppError } from "@/server/errors/app-error";
import { recordClinicAuditEvent } from "@/server/logging/audit";

export const upsertPatientSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().email().optional().or(z.literal("")),
  phone: z.string().trim().min(6).max(40),
  dateOfBirth: z.string().optional(),
  address: z.string().trim().max(240).optional(),
  emergencyContact: z.string().trim().max(160).optional(),
  medicalConditions: z.string().trim().max(1000).optional(),
  allergies: z.string().trim().max(1000).optional(),
});

export const updatePatientDraftSchema = upsertPatientSchema.partial().extend({
  draftId: z.string().uuid().optional(),
  baseUpdatedAt: z.string().nullable().optional(),
});

export class OptimisticConflictError extends Error {
  readonly serverUpdatedAt: string;
  readonly serverRecord: Record<string, unknown>;

  constructor(
    message: string,
    serverUpdatedAt: string,
    serverRecord: Record<string, unknown>,
  ) {
    super(message);
    this.name = "OptimisticConflictError";
    this.serverUpdatedAt = serverUpdatedAt;
    this.serverRecord = serverRecord;
  }
}

const appliedPatientDrafts = new Map<string, Record<string, unknown>>();

export async function listClinicPatients(clinicId: string, search?: string) {
  await requireClinicPermission(clinicId, "patients:read");
  const supabase = await createSupabaseServerClient();

  let query = supabase
    .from("patients")
    .select(
      "id, clinic_id, full_name, email, phone, date_of_birth, medical_conditions, allergies, created_at",
    )
    .eq("clinic_id", clinicId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(50);

  if (search && search.trim()) {
    const sanitized = search.trim().replace(/[,()*]/g, "");
    if (sanitized) {
      const term = `%${sanitized}%`;
      query = query.or(`full_name.ilike.${term},phone.ilike.${term},email.ilike.${term}`);
    }
  }

  const { data, error } = await query;
  if (error) {
    throw new AppError("INTERNAL_ERROR", "Unable to load clinic patients.");
  }

  return data ?? [];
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

  if (error || !data) {
    throw new AppError("INTERNAL_ERROR", "Unable to create patient.");
  }

  await recordClinicAuditEvent(supabase, {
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
    .eq("clinic_id", clinicId);

  if (parsed.baseUpdatedAt) {
    updateQuery = updateQuery.eq("updated_at", currentUpdatedAt);
  }

  const { data: updated, error: updateErr } = await updateQuery
    .select("*")
    .maybeSingle();

  if (updateErr) {
    throw new AppError("INTERNAL_ERROR", "Unable to update patient.");
  }

  if (!updated) {
    const { data: latest } = await supabase
      .from("patients")
      .select("*")
      .eq("id", patientId)
      .eq("clinic_id", clinicId)
      .maybeSingle();
    throw new OptimisticConflictError(
      "Patient record was modified on the server while you were offline.",
      ((latest?.updated_at as string | undefined) ?? currentUpdatedAt),
      (latest as Record<string, unknown>) ?? (existing as Record<string, unknown>),
    );
  }

  if (parsed.draftId) {
    if (appliedPatientDrafts.size >= 500) appliedPatientDrafts.clear();
    appliedPatientDrafts.set(
      `${clinicId}:${patientId}:${parsed.draftId}`,
      updated as Record<string, unknown>,
    );
  }

  await recordClinicAuditEvent(supabase, {
    clinicId,
    actorUserId: ctx.user.id,
    action: "patient.updated",
    entityType: "patient",
    entityId: patientId,
    summary: "Updated patient profile",
  });

  return updated;
}
