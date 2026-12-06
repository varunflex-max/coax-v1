import { z } from "zod";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";
import { requireClinicPermission } from "@/server/authorization/rbac";
import { AppError } from "@/server/errors/app-error";
import { recordClinicAuditEvent } from "@/server/logging/audit";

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
});

/**
 * Loads ONLY public clinic website data (never queries patients or clinical tables).
 */
export async function getPublicClinicWebsite(slug: string) {
  const admin = createSupabaseAdminClient();
  const { data: clinic, error } = await admin
    .from("clinics")
    .select("id, name, slug, timezone, phone, email, address, status")
    .eq("slug", slug)
    .is("deleted_at", null)
    .single();

  if (error || !clinic) {
    throw new AppError("NOT_FOUND", "Clinic website not found.");
  }

  if (clinic.status !== "active") {
    return { clinic, unavailable: true as const };
  }

  const [{ data: config }, { data: treatments }, { data: dentists }] =
    await Promise.all([
      admin
        .from("clinic_website_configs")
        .select(
          "hero_title, hero_subtitle, about_text, logo_url, hero_image_url, primary_color, font_family, opening_hours",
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

  return {
    unavailable: false as const,
    clinic,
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
    })
    .eq("clinic_id", clinicId)
    .select("*")
    .single();

  if (error || !data) {
    throw new AppError("INTERNAL_ERROR", "Unable to update website config.");
  }

  await recordClinicAuditEvent(supabase, {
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
        .single()
    : await supabase.from("treatments").insert(payload).select("*").single();

  if (error || !data) {
    throw new AppError("INTERNAL_ERROR", "Unable to save treatment.");
  }

  await recordClinicAuditEvent(supabase, {
    clinicId,
    actorUserId: ctx.user.id,
    action: parsed.id ? "treatment.updated" : "treatment.created",
    entityType: "treatment",
    entityId: data.id,
    summary: `Saved treatment "${parsed.name}"`,
  });

  return data;
}
