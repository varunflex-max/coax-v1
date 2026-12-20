import { z } from "zod";
import { uuidSchema } from "@/lib/validation/common";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { requireSensitiveStepUp } from "@/server/auth/step-up";
import { requirePlatformAdmin } from "@/server/authorization/rbac";
import { AppError } from "@/server/errors/app-error";
import { recordClinicAuditEvent } from "@/server/logging/audit";

export const toggleSuspensionSchema = z.object({
  clinicId: z.string().uuid(),
  status: z.enum(["active", "suspended"]),
});

export const reviewClinicVerificationSchema = z.object({
  action: z.enum(["approve", "reject"]),
  notes: z.string().trim().max(500).optional(),
});

/**
 * Platform Admin overview: lists clinics and subscription statuses ONLY.
 * Never queries patient or clinical tables.
 */
export async function listPlatformClinics() {
  await requirePlatformAdmin();
  const admin = createSupabaseAdminClient();

  const { data, error } = await admin
    .from("clinics")
    .select(
      "id, name, slug, status, verification_status, legal_business_name, registration_number, created_at, profiles!clinics_owner_user_id_fkey(email), subscriptions(plan_type, status, clinic_limit)",
    )
    .is("deleted_at", null)
    .order("created_at", { ascending: false });

  if (error) {
    throw new AppError("INTERNAL_ERROR", "Unable to load platform clinics.");
  }

  return data ?? [];
}

export async function setClinicSuspensionStatus(input: unknown) {
  const actor = await requirePlatformAdmin();
  const parsed = toggleSuspensionSchema.parse(input);
  await requireSensitiveStepUp(actor);
  const admin = createSupabaseAdminClient();

  const { data, error } = await admin
    .from("clinics")
    .update({ status: parsed.status })
    .eq("id", parsed.clinicId)
    .is("deleted_at", null)
    .select("id, name, slug, status")
    .single();

  if (error || !data) {
    throw new AppError("NOT_FOUND", "Clinic not found.");
  }

  await recordClinicAuditEvent(admin, {
    clinicId: data.id,
    actorUserId: actor.id,
    action:
      parsed.status === "suspended"
        ? "clinic.suspended"
        : "clinic.reactivated",
    entityType: "clinic",
    entityId: data.id,
    summary:
      parsed.status === "suspended"
        ? `Platform admin suspended clinic "${data.name}"`
        : `Platform admin reactivated clinic "${data.name}"`,
  });

  return data;
}

export async function reviewClinicVerification(
  clinicId: string,
  input: unknown,
) {
  const actor = await requirePlatformAdmin();
  uuidSchema.parse(clinicId);
  const parsed = reviewClinicVerificationSchema.parse(input);
  await requireSensitiveStepUp(actor);

  const admin = createSupabaseAdminClient();
  const nextStatus = parsed.action === "approve" ? "verified" : "rejected";

  const { data, error } = await admin
    .from("clinics")
    .update({
      verification_status: nextStatus,
      verification_reviewed_at: new Date().toISOString(),
      verification_reviewed_by: actor.id,
      verification_notes: parsed.notes ?? null,
    })
    .eq("id", clinicId)
    .is("deleted_at", null)
    .select(
      "id, name, slug, verification_status, verification_reviewed_at, verification_notes",
    )
    .maybeSingle();

  if (error || !data) {
    throw new AppError("NOT_FOUND", "Clinic not found.");
  }

  await recordClinicAuditEvent(admin, {
    clinicId: data.id,
    actorUserId: actor.id,
    action:
      parsed.action === "approve"
        ? "clinic.verification_approved"
        : "clinic.verification_rejected",
    entityType: "clinic",
    entityId: data.id,
    summary: `Platform admin ${parsed.action === "approve" ? "approved" : "rejected"} clinic verification for "${data.name}"`,
  });

  return data;
}
