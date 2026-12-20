import { z } from "zod";
import { clinicSlugSchema } from "@/lib/validation/common";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "@/lib/supabase/server";
import { MAX_CLINICS_PER_ACCOUNT } from "@/modules/contracts";
import { detectSubscriptionLock } from "@/modules/subscriptions/status";
import {
  requireAuthenticatedUser,
  requireVerifiedUser,
} from "@/server/auth/session";
import { AppError } from "@/server/errors/app-error";
import { recordClinicAuditEvent } from "@/server/logging/audit";

/** True when `timeZone` is an IANA zone Intl can resolve (e.g. "Asia/Kolkata"). */
export function isValidIanaTimeZone(timeZone: string): boolean {
  try {
    Intl.DateTimeFormat("en", { timeZone });
    return true;
  } catch {
    return false;
  }
}

export const registerClinicSchema = z.object({
  name: z.string().trim().min(3).max(100),
  slug: clinicSlugSchema,
  // An unresolvable timezone string would silently corrupt every later
  // clinic-local time computation (slots, leave, reminders), so reject it
  // at registration instead of storing it.
  timezone: z
    .string()
    .trim()
    .min(2)
    .max(64)
    .refine(isValidIanaTimeZone, "Timezone must be a valid IANA timezone (e.g. Asia/Kolkata).")
    .default("UTC"),
  phone: z.string().trim().max(40).optional(),
  email: z.string().email().optional(),
  address: z.string().trim().max(240).optional(),
  alsoDentist: z.boolean().optional(),
});

/**
 * Registers a new clinic under the authenticated Owner's subscription.
 * Strictly separate from Staff clinic-code onboarding.
 */
export async function registerOwnerClinic(input: unknown) {
  const parsed = registerClinicSchema.parse(input);
  const user = await requireVerifiedUser();
  const supabase = await createSupabaseServerClient();

  const { data: subscription, error: subError } = await supabase
    .from("subscriptions")
    .select("id, plan_type, clinic_limit, status, trial_ends_at, current_period_end")
    .eq("owner_user_id", user.id)
    .single();

  if (subError || !subscription) {
    throw new AppError(
      "FORBIDDEN",
      "Select a 7-day trial or subscription plan before registering a clinic.",
    );
  }

  const lockReason = detectSubscriptionLock({
    status: subscription.status,
    planType: subscription.plan_type,
    trialEndsAt: subscription.trial_ends_at,
    currentPeriodEnd: subscription.current_period_end,
  });
  if (lockReason) {
    throw new AppError(
      "LOCKED",
      "Your trial or subscription is inactive. Please renew to register clinics.",
    );
  }

  const { count } = await supabase
    .from("clinics")
    .select("id", { count: "exact", head: true })
    .eq("subscription_id", subscription.id)
    .is("deleted_at", null);

  const activeCount = count ?? 0;
  if (activeCount >= MAX_CLINICS_PER_ACCOUNT) {
    throw new AppError(
      "FORBIDDEN",
      `Maximum of ${MAX_CLINICS_PER_ACCOUNT} clinics reached for COAX V1.`,
    );
  }

  if (activeCount >= subscription.clinic_limit) {
    throw new AppError(
      "FORBIDDEN",
      "Upgrade your subscription tier to add another clinic.",
    );
  }

  const { data: clinic, error: clinicError } = await supabase
    .from("clinics")
    .insert({
      subscription_id: subscription.id,
      owner_user_id: user.id,
      name: parsed.name,
      slug: parsed.slug,
      timezone: parsed.timezone,
      phone: parsed.phone ?? null,
      email: parsed.email ?? user.email,
      address: parsed.address ?? null,
      status: "active",
    })
    .select("*")
    .single();

  if (clinicError || !clinic) {
    if (clinicError?.code === "23505") {
      throw new AppError("CONFLICT", "That clinic subdomain slug is already taken.");
    }
    throw new AppError("INTERNAL_ERROR", "Unable to register clinic.");
  }

  // Clinic + membership + website config are three writes with no shared
  // transaction. If a later write fails, delete the half-created clinic
  // (FK cascades clean up membership/config rows) so the owner does not
  // permanently lose a clinic_limit slot to an orphan tenant.
  const rollbackClinic = async () => {
    try {
      await createSupabaseAdminClient()
        .from("clinics")
        .delete()
        .eq("id", clinic.id);
    } catch {
      // Best effort; support can remove the orphan by clinic id.
    }
  };

  const roles = parsed.alsoDentist ? ["owner", "dentist"] : ["owner"];
  const { error: membershipError } = await supabase
    .from("clinic_memberships")
    .insert({
      clinic_id: clinic.id,
      user_id: user.id,
      roles,
      status: "active",
    });

  if (membershipError) {
    await rollbackClinic();
    throw new AppError(
      "INTERNAL_ERROR",
      "Clinic was created, but failed to assign owner membership.",
    );
  }

  const { error: websiteError } = await supabase
    .from("clinic_website_configs")
    .insert({
      clinic_id: clinic.id,
      hero_title: `Welcome to ${parsed.name}`,
      hero_subtitle: "Modern, gentle dental care.",
      about_text: `${parsed.name} provides comprehensive dental care.`,
    });

  if (websiteError) {
    await rollbackClinic();
    throw new AppError(
      "INTERNAL_ERROR",
      "Clinic was created, but failed to initialize website configuration.",
    );
  }

  await recordClinicAuditEvent(supabase, {
    clinicId: clinic.id,
    actorUserId: user.id,
    action: "clinic.created",
    entityType: "clinic",
    entityId: clinic.id,
    summary: `Registered clinic ${parsed.name} (${parsed.slug}.coax.com)`,
  });

  return clinic;
}

export async function listUserClinics() {
  const user = await requireAuthenticatedUser();
  const supabase = await createSupabaseServerClient();

  const { data, error } = await supabase
    .from("clinic_memberships")
    .select("roles, clinics!inner(id, name, slug, timezone, status)")
    .eq("user_id", user.id)
    .eq("status", "active");

  if (error) {
    throw new AppError("INTERNAL_ERROR", "Unable to load user clinics.");
  }

  return data ?? [];
}
