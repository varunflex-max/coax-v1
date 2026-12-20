import { z } from "zod";
import { uuidSchema } from "@/lib/validation/common";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "@/lib/supabase/server";
import { requireClinicPermission } from "@/server/authorization/rbac";
import { AppError } from "@/server/errors/app-error";
import { recordClinicAuditEvent } from "@/server/logging/audit";
import { checkRateLimit } from "@/server/rate-limit/limiter";

export const submitClinicVerificationSchema = z.object({
  legalBusinessName: z.string().trim().min(2).max(160),
  registrationNumber: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(
      /^[A-Za-z0-9][A-Za-z0-9 ./#-]*$/,
      "Registration number contains unsupported characters.",
    ),
  notes: z.string().trim().max(500).optional(),
});

const VERIFICATION_COLUMNS =
  "id, verification_status, legal_business_name, registration_number, verification_submitted_at, verification_reviewed_at, verification_notes, verification_applicant_notes";

/** Reads the clinic's own verification status (owner/manager only). */
export async function getClinicVerificationState(clinicId: string) {
  uuidSchema.parse(clinicId);
  await requireClinicPermission(clinicId, "clinic:settings");
  const supabase = await createSupabaseServerClient();

  const { data, error } = await supabase
    .from("clinics")
    .select(VERIFICATION_COLUMNS)
    .eq("id", clinicId)
    .is("deleted_at", null)
    .maybeSingle();

  if (error || !data) {
    throw new AppError("NOT_FOUND", "Clinic not found.");
  }
  return data;
}

/**
 * Submits (or re-submits) clinic/organisation details for Platform Admin
 * review. The clinic can never self-approve: status is forced to "pending".
 */
export async function submitClinicVerification(
  clinicId: string,
  input: unknown,
) {
  uuidSchema.parse(clinicId);
  const parsed = submitClinicVerificationSchema.parse(input);
  const ctx = await requireClinicPermission(clinicId, "clinic:settings");
  await checkRateLimit(`clinic-verification:${ctx.user.id}`, 5, 60_000);

  const admin = createSupabaseAdminClient();
  const { data: current, error: readErr } = await admin
    .from("clinics")
    .select("id, verification_status")
    .eq("id", clinicId)
    .is("deleted_at", null)
    .maybeSingle();

  if (readErr || !current) {
    throw new AppError("NOT_FOUND", "Clinic not found.");
  }
  if (current.verification_status === "verified") {
    throw new AppError("CONFLICT", "This clinic is already verified.");
  }
  if (current.verification_status === "pending") {
    throw new AppError(
      "CONFLICT",
      "Clinic verification is already pending review.",
    );
  }

  const { data, error } = await admin
    .from("clinics")
    .update({
      legal_business_name: parsed.legalBusinessName,
      registration_number: parsed.registrationNumber,
      verification_status: "pending",
      verification_submitted_at: new Date().toISOString(),
      verification_reviewed_at: null,
      verification_reviewed_by: null,
      verification_applicant_notes: parsed.notes ?? null,
    })
    .eq("id", clinicId)
    .is("deleted_at", null)
    .select(VERIFICATION_COLUMNS)
    .single();

  if (error || !data) {
    throw new AppError(
      "INTERNAL_ERROR",
      "Unable to submit clinic verification.",
    );
  }

  await recordClinicAuditEvent(admin, {
    clinicId,
    actorUserId: ctx.user.id,
    action: "clinic.verification_submitted",
    entityType: "clinic",
    entityId: clinicId,
    summary: "Clinic submitted organisation verification details for review",
  });

  return data;
}
