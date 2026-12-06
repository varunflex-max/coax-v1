import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { requirePlatformAdmin } from "@/server/authorization/rbac";
import { AppError } from "@/server/errors/app-error";

export const toggleSuspensionSchema = z.object({
  clinicId: z.string().uuid(),
  status: z.enum(["active", "suspended"]),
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
      "id, name, slug, status, created_at, profiles!clinics_owner_user_id_fkey(email), subscriptions(plan_type, status, clinic_limit)",
    )
    .is("deleted_at", null)
    .order("created_at", { ascending: false });

  if (error) {
    throw new AppError("INTERNAL_ERROR", "Unable to load platform clinics.");
  }

  return data ?? [];
}

export async function setClinicSuspensionStatus(input: unknown) {
  await requirePlatformAdmin();
  const parsed = toggleSuspensionSchema.parse(input);
  const admin = createSupabaseAdminClient();

  const { data, error } = await admin
    .from("clinics")
    .update({ status: parsed.status })
    .eq("id", parsed.clinicId)
    .select("id, name, slug, status")
    .single();

  if (error || !data) {
    throw new AppError("NOT_FOUND", "Clinic not found.");
  }

  return data;
}
