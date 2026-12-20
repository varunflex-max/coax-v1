import {
  hasClinicPermission,
  type ClinicRole,
  type Permission,
} from "@/lib/auth/roles";
import {
  detectSubscriptionLock,
  type SubscriptionLockReason,
} from "@/modules/subscriptions/status";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "@/lib/supabase/server";
import { AppError } from "@/server/errors/app-error";
import {
  requireAuthenticatedUser,
  type AuthenticatedUser,
} from "@/server/auth/session";

export interface ClinicAuthContext {
  user: AuthenticatedUser;
  clinicId: string;
  membershipId: string;
  roles: ClinicRole[];
}

/**
 * Pure RBAC check used by both server guards and unit tests.
 * Verifies active clinic membership, clinic status, and required permission.
 */
export function assertClinicMembershipPermission(params: {
  clinicId: string;
  clinicStatus: "active" | "locked" | "suspended";
  membershipStatus: "active" | "inactive" | null;
  roles: readonly ClinicRole[];
  requiredPermission: Permission;
}): void {
  if (params.clinicStatus !== "active") {
    throw new AppError(
      "LOCKED",
      "This clinic is currently locked or suspended.",
    );
  }

  if (params.membershipStatus !== "active" || params.roles.length === 0) {
    throw new AppError(
      "FORBIDDEN",
      "You do not have an active membership for this clinic.",
    );
  }

  if (!hasClinicPermission(params.roles, params.requiredPermission)) {
    throw new AppError(
      "FORBIDDEN",
      `Your role does not permit "${params.requiredPermission}".`,
    );
  }
}

/**
 * Reads a clinic's subscription via the service-role client (RLS restricts
 * subscription SELECTs to the owner only) and returns its lock reason if any.
 */
export async function fetchSubscriptionLockReason(
  subscriptionId: string,
): Promise<SubscriptionLockReason | null> {
  const admin = createSupabaseAdminClient();
  const { data: sub } = await admin
    .from("subscriptions")
    .select("status, plan_type, trial_ends_at, current_period_end")
    .eq("id", subscriptionId)
    .maybeSingle();

  if (!sub) return null;

  return detectSubscriptionLock({
    status: sub.status as string,
    planType: sub.plan_type as string,
    trialEndsAt: sub.trial_ends_at as string | null,
    currentPeriodEnd: sub.current_period_end as string | null,
  });
}

/**
 * Server-side guard that resolves the authenticated user, verifies their
 * membership in `clinicId`, checks clinic status, and enforces RBAC.
 */
export async function requireClinicPermission(
  clinicId: string,
  requiredPermission: Permission,
): Promise<ClinicAuthContext> {
  const user = await requireAuthenticatedUser();
  const supabase = await createSupabaseServerClient();

  const { data: clinic, error: clinicError } = await supabase
    .from("clinics")
    .select("id, status, subscription_id")
    .eq("id", clinicId)
    .is("deleted_at", null)
    .single();

  if (clinicError || !clinic) {
    throw new AppError("NOT_FOUND", "Clinic not found.");
  }

  let effectiveStatus = clinic.status as "active" | "locked" | "suspended";
  if (
    effectiveStatus === "active" &&
    clinic.subscription_id &&
    requiredPermission !== "subscription:manage"
  ) {
    const lockReason = await fetchSubscriptionLockReason(clinic.subscription_id);
    if (lockReason) {
      effectiveStatus = "locked";
    }
  }

  const { data: membership, error: memberError } = await supabase
    .from("clinic_memberships")
    .select("id, roles, status")
    .eq("clinic_id", clinicId)
    .eq("user_id", user.id)
    .single();

  if (memberError || !membership) {
    throw new AppError(
      "FORBIDDEN",
      "You do not belong to the requested clinic.",
    );
  }

  const roles = (membership.roles ?? []) as ClinicRole[];
  assertClinicMembershipPermission({
    clinicId,
    clinicStatus: effectiveStatus,
    membershipStatus: membership.status as "active" | "inactive",
    roles,
    requiredPermission,
  });

  return {
    user,
    clinicId,
    membershipId: membership.id as string,
    roles,
  };
}

/**
 * Verifies COAX Platform Administrator privilege.
 * Platform Admins are explicitly separated from clinic clinical records.
 */
export async function requirePlatformAdmin(): Promise<AuthenticatedUser> {
  const user = await requireAuthenticatedUser();
  const supabase = await createSupabaseServerClient();

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("is_platform_admin")
    .eq("id", user.id)
    .single();

  if (error || !profile?.is_platform_admin) {
    throw new AppError("FORBIDDEN", "Platform Administrator access required.");
  }

  return user;
}
