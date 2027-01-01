import { z } from "zod";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";
import {
  fetchSubscriptionLockReason,
  requireClinicPermission,
} from "@/server/authorization/rbac";
import { AppError } from "@/server/errors/app-error";
import { recordClinicAuditEvent } from "@/server/logging/audit";

const httpUrlSchema = z
  .string()
  .url()
  .refine((value) => {
    try {
      const parsed = new URL(value);
      return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
      return false;
    }
  }, "URL must start with http:// or https://");

export const upsertTreatmentSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(600).optional(),
  durationMinutes: z.number().int().min(5).max(480),
  isInstantBookable: z.boolean(),
  displayPriceUsd: z.number().nonnegative().nullable().optional(),
  isActive: z.boolean().default(true),
});

export const updateWebsiteConfigSchema = z.object({
  heroTitle: z.string().trim().min(3).max(160),
  heroSubtitle: z.string().trim().max(300).optional(),
  aboutText: z.string().trim().max(2000).optional(),
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  fontFamily: z.string().trim().min(2).max(60).optional(),
  // Restrict to http(s): zod's .url() also accepts javascript:/data: URLs,
  // which must never be stored as logo/hero destinations on a public page.
  logoUrl: httpUrlSchema.nullable().optional(),
  heroImageUrl: httpUrlSchema.nullable().optional(),
  // Bounded: at most 31 day-keys of short strings (the real data is a week).
  openingHours: z
    .record(z.string().max(40), z.string().max(200))
    .refine((v) => Object.keys(v).length <= 31, {
      message: "Opening hours supports at most 31 day entries.",
    })
    .optional()
    .nullable(),
  isPublished: z.boolean().optional(),
});

/**
 * Loads ONLY public clinic website data (never queries patients or clinical tables).
 */
export async function getPublicClinicWebsite(slug: string) {
  const admin = createSupabaseAdminClient();

  const { data: clinic, error } = await admin
    .from("clinics")
    .select("id, name, slug, timezone, phone, email, address, status, subscription_id")
    .eq("slug", slug)
    .is("deleted_at", null)
    .single();

  if (error || !clinic) {
    throw new AppError("NOT_FOUND", "Clinic website not found.");
  }

  const { subscription_id: subscriptionId, ...publicClinic } = clinic;

  if (publicClinic.status !== "active") {
    return { clinic: publicClinic, unavailable: true as const };
  }

  if (subscriptionId) {
    const lockReason = await fetchSubscriptionLockReason(subscriptionId);
    if (lockReason) {
      return {
        clinic: { ...publicClinic, status: "locked" as const },
        unavailable: true as const,
      };
    }
  }

  const [
    { data: config, error: configError },
    { data: treatments, error: treatmentsError },
    { data: dentists, error: dentistsError },
  ] = await Promise.all([
    admin
      .from("clinic_website_configs")
      .select(
        "hero_title, hero_subtitle, about_text, logo_url, hero_image_url, primary_color, font_family, opening_hours, is_published",
      )
      .eq("clinic_id", clinic.id)
      .eq("is_published", true)
      .maybeSingle(),
    admin
      .from("treatments")
      .select(
        "id, name, description, duration_minutes, is_instant_bookable, display_price_usd",
      )
      .eq("clinic_id", clinic.id)
      .eq("is_active", true)
      .order("name"),
    admin
      .from("clinic_memberships")
      .select("id, display_title, bio, avatar_url, profiles!inner(full_name)")
      .eq("clinic_id", clinic.id)
      .eq("status", "active")
      .contains("roles", ["dentist"]),
  ]);

  if (configError || treatmentsError || dentistsError) {
    throw new AppError("INTERNAL_ERROR", "Unable to load public clinic website data.");
  }

  return {
    unavailable: false as const,
    clinic: publicClinic,
    config,
    treatments: treatments ?? [],
    dentists: dentists ?? [],
  };
}

export async function updateClinicWebsiteConfig(
  clinicId: string,
  input: unknown,
) {
  const parsed = updateWebsiteConfigSchema.parse(input);
  const ctx = await requireClinicPermission(clinicId, "website:manage");
  const supabase = await createSupabaseServerClient();

  const { data, error } = await supabase
    .from("clinic_website_configs")
    .update({
      hero_title: parsed.heroTitle,
      hero_subtitle: parsed.heroSubtitle ?? null,
      about_text: parsed.aboutText ?? null,
      ...(parsed.primaryColor ? { primary_color: parsed.primaryColor } : {}),
      ...(parsed.fontFamily ? { font_family: parsed.fontFamily } : {}),
      ...(parsed.logoUrl !== undefined ? { logo_url: parsed.logoUrl } : {}),
      ...(parsed.heroImageUrl !== undefined ? { hero_image_url: parsed.heroImageUrl } : {}),
      ...(parsed.openingHours !== undefined ? { opening_hours: parsed.openingHours } : {}),
      ...(parsed.isPublished !== undefined ? { is_published: parsed.isPublished } : {}),
    })
    .eq("clinic_id", clinicId)
    .select("*")
    .single();

  if (error || !data) {
    throw new AppError("INTERNAL_ERROR", "Unable to update website config.");
  }

  await recordClinicAuditEvent({
    clinicId,
    actorUserId: ctx.user.id,
    action: "website.updated",
    entityType: "clinic_website_config",
    entityId: data.id,
    summary: "Updated public clinic website settings",
  });

  return data;
}

export async function upsertClinicTreatment(clinicId: string, input: unknown) {
  const parsed = upsertTreatmentSchema.parse(input);
  const ctx = await requireClinicPermission(clinicId, "treatments:manage");
  const supabase = await createSupabaseServerClient();

  const payload = {
    clinic_id: clinicId,
    name: parsed.name,
    description: parsed.description ?? null,
    duration_minutes: parsed.durationMinutes,
    is_instant_bookable: parsed.isInstantBookable,
    display_price_usd: parsed.displayPriceUsd ?? null,
    is_active: parsed.isActive,
  };

  const { data, error } = parsed.id
    ? await supabase
        .from("treatments")
        .update(payload)
        .eq("id", parsed.id)
        .eq("clinic_id", clinicId)
        .select("*")
        .maybeSingle()
    : await supabase.from("treatments").insert(payload).select("*").single();

  if (error) {
    throw new AppError("INTERNAL_ERROR", "Unable to save treatment.");
  }
  if (!data) {
    throw new AppError("NOT_FOUND", "Treatment not found for this clinic.");
  }

  await recordClinicAuditEvent({
    clinicId,
    actorUserId: ctx.user.id,
    action: parsed.id ? "treatment.updated" : "treatment.created",
    entityType: "treatment",
    entityId: data.id,
    summary: `Saved treatment "${parsed.name}"`,
  });

  return data;
}
