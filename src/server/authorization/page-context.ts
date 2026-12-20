import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";
import type { ClinicRole } from "@/lib/auth/roles";
import {
  detectSubscriptionLock,
  type SubscriptionLockReason,
} from "@/modules/subscriptions/status";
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

  // Mirror the API guard exactly so the shell can explain a 423 before it hits.
  // Like the API guard, this must read via the service-role client: RLS only
  // exposes the subscription to its owner, so a user-scoped read would return
  // zero rows for every other staff member and hide the lock from them.
  let subscriptionIssue: SubscriptionLockReason | null = null;
  if (clinic.subscription_id) {
    const admin = createSupabaseAdminClient();
    const { data: sub } = await admin
      .from("subscriptions")
      .select("status, plan_type, trial_ends_at, current_period_end")
      .eq("id", clinic.subscription_id)
      .maybeSingle();

    if (sub) {
      subscriptionIssue = detectSubscriptionLock({
        status: sub.status as string,
        planType: sub.plan_type as string,
        trialEndsAt: sub.trial_ends_at as string | null,
        currentPeriodEnd: sub.current_period_end as string | null,
      });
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
