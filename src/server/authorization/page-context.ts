import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ClinicRole } from "@/lib/auth/roles";
import { getOptionalUser, type AuthenticatedUser } from "@/server/auth/session";

export interface ClinicSummaryItem {
  id: string;
  name: string;
  slug: string;
  timezone: string;
  status: "active" | "locked" | "suspended";
}

export type AdminPageAccessResult =
  | { status: "unauthenticated" }
  | { status: "not_found" }
  | { status: "forbidden"; user: AuthenticatedUser; clinicName: string }
  | { status: "locked"; user: AuthenticatedUser; clinic: ClinicSummaryItem }
  | {
      status: "ok";
      user: AuthenticatedUser;
      clinic: ClinicSummaryItem;
      membershipId: string;
      activeRoles: ClinicRole[];
      userClinics: ClinicSummaryItem[];
    };

/**
 * Server-side guard for /site/[slug]/admin/* pages.
 * Verifies Supabase Auth session, clinic existence, active membership, and clinic status.
 */
export async function resolveClinicAdminPageContext(
  slug: string,
): Promise<AdminPageAccessResult> {
  const user = await getOptionalUser();
  if (!user) {
    return { status: "unauthenticated" };
  }

  const supabase = await createSupabaseServerClient();

  const { data: clinic, error: clinicErr } = await supabase
    .from("clinics")
    .select("id, name, slug, timezone, status")
    .eq("slug", slug)
    .is("deleted_at", null)
    .maybeSingle();

  if (clinicErr || !clinic) {
    return { status: "not_found" };
  }

  const clinicSummary: ClinicSummaryItem = {
    id: clinic.id as string,
    name: clinic.name as string,
    slug: clinic.slug as string,
    timezone: (clinic.timezone as string) ?? "UTC",
    status: clinic.status as "active" | "locked" | "suspended",
  };

  const { data: membership, error: memberErr } = await supabase
    .from("clinic_memberships")
    .select("id, roles, status")
    .eq("clinic_id", clinicSummary.id)
    .eq("user_id", user.id)
    .eq("status", "active")
    .maybeSingle();

  const roles = (membership?.roles ?? []) as ClinicRole[];
  if (memberErr || !membership || roles.length === 0) {
    return {
      status: "forbidden",
      user,
      clinicName: clinicSummary.name,
    };
  }

  if (clinicSummary.status !== "active") {
    return {
      status: "locked",
      user,
      clinic: clinicSummary,
    };
  }

  const { data: allMemberships } = await supabase
    .from("clinic_memberships")
    .select("clinics!inner(id, name, slug, timezone, status)")
    .eq("user_id", user.id)
    .eq("status", "active");

  const userClinics: ClinicSummaryItem[] = (allMemberships ?? [])
    .map((m) => {
      const c = Array.isArray(m.clinics) ? m.clinics[0] : m.clinics;
      if (!c) return null;
      return {
        id: c.id as string,
        name: c.name as string,
        slug: c.slug as string,
        timezone: (c.timezone as string) ?? "UTC",
        status: c.status as "active" | "locked" | "suspended",
      };
    })
    .filter((c): c is ClinicSummaryItem => Boolean(c));

  return {
    status: "ok",
    user,
    clinic: clinicSummary,
    membershipId: membership.id as string,
    activeRoles: roles,
    userClinics: userClinics.length > 0 ? userClinics : [clinicSummary],
  };
}
