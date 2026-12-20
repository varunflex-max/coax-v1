/**
 * Single source of truth for "is this subscription still entitled?".
 *
 * The API guard (`requireClinicPermission`) and the admin page shell must agree,
 * otherwise the UI renders working-looking screens whose every action fails
 * with 423 LOCKED. Both call `detectSubscriptionLock`.
 */

export type SubscriptionLockReason =
  | "subscription_expired"
  | "subscription_cancelled"
  | "payment_past_due"
  | "subscription_locked"
  | "trial_expired"
  | "billing_period_ended";

export interface SubscriptionStatusInput {
  status: string | null | undefined;
  planType: string | null | undefined;
  trialEndsAt: string | null | undefined;
  currentPeriodEnd: string | null | undefined;
}

function toTime(value: string | null | undefined): number | null {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
}

/**
 * Returns the reason the subscription no longer grants access, or `null` when
 * it is still valid.
 */
export function detectSubscriptionLock(
  input: SubscriptionStatusInput,
  now: Date = new Date(),
): SubscriptionLockReason | null {
  const nowMs = now.getTime();

  if (input.status === "expired") return "subscription_expired";
  if (input.status === "cancelled") return "subscription_cancelled";
  if (input.status === "past_due") return "payment_past_due";
  // 'locked' is a valid subscription_status enum value (see migration 0001)
  // and registerOwnerClinic already treats it as inactive; without this branch
  // a locked subscription with a future period end would be seen as entitled.
  if (input.status === "locked") return "subscription_locked";

  if (input.planType === "trial") {
    const trialEnds = toTime(input.trialEndsAt);
    if (trialEnds !== null && trialEnds <= nowMs) return "trial_expired";
    return null;
  }

  const periodEnds = toTime(input.currentPeriodEnd);
  if (periodEnds !== null && periodEnds <= nowMs) return "billing_period_ended";

  return null;
}

/** Human-readable, non-alarming explanation for the admin shell banner. */
export function describeSubscriptionLock(reason: SubscriptionLockReason): {
  title: string;
  body: string;
} {
  switch (reason) {
    case "trial_expired":
      return {
        title: "Your 7-day trial has ended",
        body: "Your clinic data is safe and retained. Choose a plan to restore full access for your team.",
      };
    case "billing_period_ended":
      return {
        title: "Your billing period has ended",
        body: "Your clinic data is safe and retained. Renew your plan to restore full access for your team.",
      };
    case "payment_past_due":
      return {
        title: "A payment is past due",
        body: "We could not collect the latest payment. Settle the balance to restore full access.",
      };
    case "subscription_locked":
      return {
        title: "Your subscription is locked",
        body: "Your clinic data is safe and retained. Contact COAX support or start a new plan to restore full access.",
      };
    case "subscription_cancelled":
      return {
        title: "Your subscription was cancelled",
        body: "Your clinic data is safe and retained. Start a new plan to restore full access.",
      };
    case "subscription_expired":
      return {
        title: "Your subscription has expired",
        body: "Your clinic data is safe and retained. Choose a plan to restore full access for your team.",
      };
  }
}
