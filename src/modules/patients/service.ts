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
    const term = `%${search.trim()}%`;
    query = query.or(`full_name.ilike.${term},phone.ilike.${term},email.ilike.${term}`);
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
