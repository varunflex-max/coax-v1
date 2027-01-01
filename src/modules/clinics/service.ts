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
 * Uses atomic RPC create_clinic_with_defaults to eliminate partial-write failures
 * and guarantee default schedule seeding when owner is also a dentist.
 * Strictly separate from Staff clinic-code onboarding.
 */
export async function registerOwnerClinic(input: unknown) {
  const parsed = registerClinicSchema.parse(input);
  const user = await requireVerifiedUser();
  const admin = createSupabaseAdminClient();

  // Call atomic RPC — handles subscription lock, limit checks, clinic creation,
  // membership, default schedule (if alsoDentist), website config atomically
  const { data: rpcResult, error: rpcErr } = await admin.rpc(
    "create_clinic_with_defaults",
    {
      p_owner_user_id: user.id,
      p_name: parsed.name,
      p_slug: parsed.slug,
      p_timezone: parsed.timezone,
      p_phone: parsed.phone ?? null,
      p_email: parsed.email ?? user.email,
      p_address: parsed.address ?? null,
      p_also_dentist: parsed.alsoDentist ?? false,
    },
  );

  if (rpcErr) {
    const msg = rpcErr.message ?? "Unable to register clinic.";
    if (msg.startsWith("CONFLICT:")) {
      throw new AppError("CONFLICT", msg.replace("CONFLICT: ", ""));
    }
    if (msg.startsWith("VALIDATION_ERROR:")) {
      throw new AppError("VALIDATION_ERROR", msg.replace("VALIDATION_ERROR: ", ""));
    }
    if (msg.startsWith("NOT_FOUND:")) {
      throw new AppError("NOT_FOUND", msg.replace("NOT_FOUND: ", ""));
    }
    if (msg.startsWith("LOCKED:")) {
      throw new AppError("LOCKED", msg.replace("LOCKED: ", ""));
    }
    if (msg.startsWith("FORBIDDEN:")) {
      throw new AppError("FORBIDDEN", msg.replace("FORBIDDEN: ", ""));
    }
    throw new AppError("INTERNAL_ERROR", msg);
  }

  if (!rpcResult || rpcResult.length === 0) {
    throw new AppError("INTERNAL_ERROR", "Clinic created but no data returned.");
  }

  const clinic = rpcResult[0];

  // Return shape compatible with existing callers
  return {
    id: clinic.clinic_id,
    name: parsed.name,
    slug: parsed.slug,
    timezone: parsed.timezone,
    phone: parsed.phone ?? null,
    email: parsed.email ?? user.email,
    address: parsed.address ?? null,
    status: "active",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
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
