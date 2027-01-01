import { unwrapRelation } from "@/lib/supabase/relations";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ClinicRole } from "@/lib/auth/roles";
import type { SubscriptionLockReason } from "@/modules/subscriptions/status";
import { fetchSubscriptionLockReason } from "@/server/authorization/rbac";
import { getOptionalUser, type AuthenticatedUser } from "@/server/auth/session";
import { AppError } from "@/server/errors/app-error";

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
      /**
       * Non-null when the clinic's subscription no longer grants access. The
       * API already rejects reads/writes in this state (423), so the shell must
       * tell the user instead of failing every action silently.
       */
      subscriptionIssue: SubscriptionLockReason | null;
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
    .select("id, name, slug, timezone, status, subscription_id")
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
    .eq("status", "active")
    .is("clinics.deleted_at", null);

  const userClinics: ClinicSummaryItem[] = (allMemberships ?? [])
    .map((m) => {
      const c = unwrapRelation(m.clinics);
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

  // Mirror the API guard exactly so the shell can explain a 423 before it hits.
  let subscriptionIssue: SubscriptionLockReason | null = null;
  if (clinic.subscription_id) {
    try {
      subscriptionIssue = await fetchSubscriptionLockReason(
        clinic.subscription_id,
      );
    } catch (err) {
      if (err instanceof AppError && err.code === "LOCKED") {
        subscriptionIssue = "subscription_locked";
      } else {
        throw err;
      }
    }
  }

  return {
    status: "ok",
    user,
    clinic: clinicSummary,
    membershipId: membership.id as string,
    activeRoles: roles,
    userClinics: userClinics.length > 0 ? userClinics : [clinicSummary],
    subscriptionIssue,
  };
}
