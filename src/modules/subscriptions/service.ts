import { z } from "zod";
import {
  createRazorpayOrder,
  fetchRazorpayOrder,
  verifyRazorpayPaymentSignature,
} from "@/lib/razorpay/client";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";
import { getPlanPriceUsd, MAX_CLINICS_PER_ACCOUNT } from "@/modules/contracts";
import { requireVerifiedUser } from "@/server/auth/session";
import { AppError } from "@/server/errors/app-error";
import { checkRateLimit } from "@/server/rate-limit/limiter";

export type PlanType = "trial" | "monthly" | "six_month";

/**
 * Authoritative COAX V1 USD subscription pricing calculator.
 * Preserves approved pricing exactly.
 */
export function getSubscriptionPriceUsd(
  planType: PlanType,
  clinicCount: number,
): number {
  if (clinicCount < 1 || clinicCount > MAX_CLINICS_PER_ACCOUNT) {
    throw new AppError(
      "VALIDATION_ERROR",
      `Clinic count must be between 1 and ${MAX_CLINICS_PER_ACCOUNT}.`,
    );
  }

  if (planType === "trial") {
    if (clinicCount > 1) {
      throw new AppError(
        "VALIDATION_ERROR",
        "The 7-day free trial covers 1 clinic only.",
      );
    }
    return 0;
  }

  return getPlanPriceUsd(planType, clinicCount);
}

/**
 * Calculates immediate mid-cycle upgrade difference when adding clinics
 * crosses a pricing tier. Downgrades return 0 (no mid-cycle refund).
 */
export function calculateMidCycleUpgradeUsd(params: {
  planType: Exclude<PlanType, "trial">;
  currentClinicLimit: number;
  requestedClinicLimit: number;
}): number {
  const currentPrice = getSubscriptionPriceUsd(
    params.planType,
    params.currentClinicLimit,
  );
  const newPrice = getSubscriptionPriceUsd(
    params.planType,
    params.requestedClinicLimit,
  );
  return Math.max(0, newPrice - currentPrice);
}

export function isTrialExpired(
  planType: PlanType,
  trialEndsAt: string | null,
  now = new Date(),
): boolean {
  if (planType !== "trial" || !trialEndsAt) return false;
  return new Date(trialEndsAt).getTime() <= now.getTime();
}

const EXPORT_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Enforces the approved 30-day post-expiry/cancellation data export window.
 */
export function isWithinThirtyDayExportWindow(params: {
  status: string;
  planType: PlanType;
  trialEndsAt: string | null;
  currentPeriodEnd: string | null;
  updatedAt: string | null;
  now?: Date;
}): boolean {
  const now = params.now ?? new Date();
  if (
    params.status === "active" ||
    (params.status === "trialing" &&
      !isTrialExpired(params.planType, params.trialEndsAt, now))
  ) {
    return true;
  }

  const anchorIso =
    params.currentPeriodEnd ?? params.trialEndsAt ?? params.updatedAt;
  if (!anchorIso) return false;

  const anchorMs = new Date(anchorIso).getTime();
  if (Number.isNaN(anchorMs)) return false;

  return now.getTime() - anchorMs <= EXPORT_WINDOW_MS;
}

export async function startSevenDayTrial(now = new Date()) {
  const user = await requireVerifiedUser();
  const supabase = await createSupabaseServerClient();

  const { data: existing } = await supabase
    .from("subscriptions")
    .select("id, status")
    .eq("owner_user_id", user.id)
    .maybeSingle();

  if (existing) {
    throw new AppError(
      "CONFLICT",
      "A subscription or trial already exists for this account.",
    );
  }

  const trialEndsAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  // Migration 0006 restricts subscriptions to SELECT-only for owners
  // (mutations are service_role-only), so the insert must use the
  // server-only admin client.
  const admin = createSupabaseAdminClient();

  const { data, error } = await admin
    .from("subscriptions")
    .insert({
      owner_user_id: user.id,
      plan_type: "trial",
      clinic_limit: 1,
      status: "trialing",
      trial_ends_at: trialEndsAt.toISOString(),
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new AppError("INTERNAL_ERROR", "Could not activate 7-day trial.");
  }

  return data;
}

export async function createSubscriptionCheckout(input: unknown) {
  const user = await requireVerifiedUser();
  const parsed = z
    .object({
      planType: z.enum(["monthly", "six_month"]),
      clinicLimit: z.number().int().min(1).max(MAX_CLINICS_PER_ACCOUNT),
    })
    .parse(input);

  const amountUsd = getSubscriptionPriceUsd(parsed.planType, parsed.clinicLimit);
  const order = await createRazorpayOrder({
    amountUsd,
    receipt: `coax_sub_${user.id.slice(0, 8)}_${Date.now()}`,
    notes: {
      ownerUserId: user.id,
      planType: parsed.planType,
      clinicLimit: String(parsed.clinicLimit),
    },
  });

  return {
    ...order,
    amountUsd,
    planType: parsed.planType,
    clinicLimit: parsed.clinicLimit,
  };
}

export async function createMidCycleUpgradeCheckout(input: unknown) {
  const user = await requireVerifiedUser();
  const parsed = z
    .object({
      requestedClinicLimit: z.number().int().min(2).max(MAX_CLINICS_PER_ACCOUNT),
    })
    .parse(input);

  const supabase = await createSupabaseServerClient();
  const { data: sub, error } = await supabase
    .from("subscriptions")
    .select("id, plan_type, clinic_limit, status, pending_clinic_limit")
    .eq("owner_user_id", user.id)
    .single();

  if (error || !sub) {
    throw new AppError("NOT_FOUND", "No active subscription found.");
  }

  if (sub.plan_type === "trial") {
    throw new AppError(
      "FORBIDDEN",
      "Upgrade from the 7-day trial to a paid monthly or six-month plan first.",
    );
  }

  if (parsed.requestedClinicLimit <= sub.clinic_limit) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Requested clinic limit must exceed your current tier. Downgrades take effect at the next billing cycle.",
    );
  }

  // A pending upgrade is bound to one tier: overwriting it with a different
  // tier would strand the earlier order (paid, but neither the direct
  // verification nor the webhook will apply it, because both require the
  // pending tier to match the order). Re-checkout for the same pending tier
  // is allowed; changing tier waits until the pending upgrade resolves.
  if (
    sub.pending_clinic_limit !== null &&
    sub.pending_clinic_limit !== undefined &&
    sub.pending_clinic_limit !== parsed.requestedClinicLimit
  ) {
    throw new AppError(
      "CONFLICT",
      "A different clinic tier upgrade is already pending. Complete that checkout first, or contact support to clear the pending upgrade.",
    );
  }

  const differenceUsd = calculateMidCycleUpgradeUsd({
    planType: sub.plan_type as Exclude<PlanType, "trial">,
    currentClinicLimit: sub.clinic_limit,
    requestedClinicLimit: parsed.requestedClinicLimit,
  });

  const order = await createRazorpayOrder({
    amountUsd: differenceUsd,
    receipt: `coax_upg_${sub.id.slice(0, 8)}_${Date.now()}`,
    notes: {
      subscriptionId: sub.id,
      requestedClinicLimit: String(parsed.requestedClinicLimit),
    },
  });

  // Migration 0006 restricts subscriptions to SELECT-only for owners
  // (mutations are service_role-only), so this write must use the
  // server-only admin client.
  const admin = createSupabaseAdminClient();
  const { error: pendingErr } = await admin
    .from("subscriptions")
    .update({ pending_clinic_limit: parsed.requestedClinicLimit })
    .eq("id", sub.id);

  if (pendingErr) {
    throw new AppError(
      "INTERNAL_ERROR",
      "Unable to record the pending clinic tier upgrade.",
    );
  }

  return {
    ...order,
    differenceUsd,
    requestedClinicLimit: parsed.requestedClinicLimit,
  };
}

/**
 * Claims a Razorpay payment idempotency marker BEFORE any entitlement write.
 *
 * The webhook_events primary key makes the claim atomic: two concurrent
 * verify calls (double-click, client retry, webhook racing the redirect)
 * cannot both redeem the same payment. If the entitlement writes then fail,
 * `releasePaymentRedemption` removes the claim so the paid payment is not
 * burned and the caller can retry.
 */
async function claimPaymentRedemption(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  paymentEventId: string,
): Promise<void> {
  const { error } = await admin.from("webhook_events").insert({
    id: paymentEventId,
    event_type: "payment.verified",
  });

  if (error) {
    if (error.code === "23505") {
      throw new AppError(
        "CONFLICT",
        "This Razorpay payment has already been redeemed.",
      );
    }
    throw new AppError(
      "INTERNAL_ERROR",
      "Unable to record payment verification.",
    );
  }
}

/** Best-effort rollback of a redemption claim after a downstream failure. */
async function releasePaymentRedemption(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  paymentEventId: string,
): Promise<void> {
  try {
    await admin.from("webhook_events").delete().eq("id", paymentEventId);
  } catch {
    // The claim row stays; a retry surfaces "already redeemed" and support
    // can clear the marker manually using the payment id.
  }
}

/**
 * Verifies a Razorpay checkout payment server-side.
 *
 * The signed payment (order_id|payment_id) is the only client input that is
 * trusted. The plan, tier, owner and amount are all re-derived from the
 * authoritative Razorpay order so a caller cannot pay for one tier and claim
 * another. Handles both first-time/renewal checkouts and mid-cycle tier
 * upgrades.
 */
export async function verifyAndActivateSubscriptionPayment(input: unknown) {
  const user = await requireVerifiedUser();
  // Abuse protection: signature verification is timing-safe and HMAC-bound,
  // but the endpoint also performs Razorpay API lookups and entitlement
  // writes, so it is rate limited like the other sensitive auth'd endpoints.
  await checkRateLimit(`verify-payment:${user.id}`, 10, 60_000);
  const parsed = z
    .object({
      razorpayOrderId: z.string().min(4),
      razorpayPaymentId: z.string().min(4),
      razorpaySignature: z.string().min(10),
    })
    .parse(input);

  const valid = verifyRazorpayPaymentSignature({
    orderId: parsed.razorpayOrderId,
    paymentId: parsed.razorpayPaymentId,
    signature: parsed.razorpaySignature,
  });

  if (!valid) {
    throw new AppError("UNAUTHORIZED", "Invalid Razorpay payment signature.");
  }

  const order = await fetchRazorpayOrder(parsed.razorpayOrderId);
  if (order.currency !== "USD") {
    throw new AppError(
      "FORBIDDEN",
      "Razorpay order currency does not match COAX USD billing.",
    );
  }
  if (order.status !== "paid") {
    // A valid signature over an unpaid/zero-authorized order must never
    // activate entitlements. The webhook path enforces the same rule.
    throw new AppError(
      "CONFLICT",
      "Razorpay order is not marked paid yet.",
    );
  }

  const notes = order.notes ?? {};
  const admin = createSupabaseAdminClient();

  // Resolve and validate the intended purchase from the order itself.
  const upgradeSubscriptionId = notes.subscriptionId;
  const upgradeRequestedLimit = notes.requestedClinicLimit
    ? Number(notes.requestedClinicLimit)
    : null;

  let upgradePlanType: Exclude<PlanType, "trial"> | null = null;
  let upgradeAlreadyApplied = false;
  let expectedAmountCents: number;

  if (upgradeSubscriptionId) {
    const { data: sub, error: subErr } = await admin
      .from("subscriptions")
      .select(
        "id, owner_user_id, plan_type, clinic_limit, pending_clinic_limit, status, current_period_end",
      )
      .eq("id", upgradeSubscriptionId)
      .maybeSingle();

    if (subErr || !sub || sub.owner_user_id !== user.id) {
      throw new AppError("FORBIDDEN", "Upgrade order does not belong to you.");
    }
    if (sub.plan_type !== "monthly" && sub.plan_type !== "six_month") {
      throw new AppError(
        "FORBIDDEN",
        "Upgrade a paid monthly or six-month plan to change clinic count.",
      );
    }
    if (
      upgradeRequestedLimit === null ||
      !Number.isInteger(upgradeRequestedLimit) ||
      upgradeRequestedLimit < 2 ||
      upgradeRequestedLimit > MAX_CLINICS_PER_ACCOUNT
    ) {
      throw new AppError(
        "VALIDATION_ERROR",
        `Requested clinic limit must be between 2 and ${MAX_CLINICS_PER_ACCOUNT}.`,
      );
    }

    upgradePlanType = sub.plan_type;

    // Require the pending tier to match this order, exactly like the webhook
    // path. Without it, an order minted for tier A could be redeemed after
    // the pending tier moved to B and silently grant tier A at B-era pricing
    // (or vice versa). The one exception is a retry of an upgrade that a
    // previous attempt already applied (pending cleared, limit reached):
    // that is proof of payment for this tier, and re-running the remaining
    // steps (clinic reactivation) must stay possible.
    const alreadyApplied =
      sub.pending_clinic_limit === null &&
      sub.clinic_limit === upgradeRequestedLimit;
    if (alreadyApplied) {
      upgradeAlreadyApplied = true;
      expectedAmountCents = order.amount;
    } else {
      if (sub.pending_clinic_limit !== upgradeRequestedLimit) {
        throw new AppError(
          "CONFLICT",
          "This upgrade order no longer matches the pending clinic tier.",
        );
      }
      const differenceUsd = calculateMidCycleUpgradeUsd({
        planType: sub.plan_type,
        currentClinicLimit: sub.clinic_limit,
        requestedClinicLimit: upgradeRequestedLimit,
      });

      if (differenceUsd <= 0) {
        throw new AppError(
          "CONFLICT",
          "This upgrade does not add any clinics. Downgrades take effect at the next billing cycle.",
        );
      }
      expectedAmountCents = differenceUsd * 100;
    }
  } else {
    if (notes.ownerUserId !== user.id) {
      throw new AppError(
        "FORBIDDEN",
        "Razorpay order does not belong to the signed-in owner.",
      );
    }
    if (notes.planType !== "monthly" && notes.planType !== "six_month") {
      throw new AppError("VALIDATION_ERROR", "Razorpay order has no valid plan.");
    }
    const clinicLimit = Number(notes.clinicLimit);
    if (
      !Number.isInteger(clinicLimit) ||
      clinicLimit < 1 ||
      clinicLimit > MAX_CLINICS_PER_ACCOUNT
    ) {
      throw new AppError(
        "VALIDATION_ERROR",
        `Order clinic limit must be between 1 and ${MAX_CLINICS_PER_ACCOUNT}.`,
      );
    }
    expectedAmountCents = getSubscriptionPriceUsd(notes.planType, clinicLimit) * 100;
  }

  if (order.amount !== expectedAmountCents) {
    throw new AppError(
      "FORBIDDEN",
      "Razorpay amount does not match COAX pricing for this plan.",
    );
  }

  // Idempotency: claim the payment marker atomically before any entitlement
  // write, so concurrent retries cannot redeem the same payment twice. The
  // try/catch below releases the claim if an entitlement write fails, so a
  // transient error does not burn a paid payment.
  const paymentEventId = `payment:${parsed.razorpayPaymentId}`;
  await claimPaymentRedemption(admin, paymentEventId);

  try {
  if (upgradeSubscriptionId && upgradePlanType && upgradeRequestedLimit !== null) {
    if (upgradeAlreadyApplied) {
      // A previous attempt applied the tier but failed before reactivating
      // clinics (or the client never saw success). Finish the job instead of
      // rejecting the retry: the payment was already verified and claimed.
      const { data: currentSub, error: currentErr } = await admin
        .from("subscriptions")
        .select("id, plan_type, clinic_limit, status, current_period_end")
        .eq("id", upgradeSubscriptionId)
        .eq("owner_user_id", user.id)
        .single();
      if (currentErr || !currentSub) {
        throw new AppError("INTERNAL_ERROR", "Unable to load subscription.");
      }
      const { error: clinicErr } = await admin
        .from("clinics")
        .update({ status: "active" })
        .eq("subscription_id", currentSub.id)
        .eq("status", "locked");
      if (clinicErr) {
        throw new AppError("INTERNAL_ERROR", "Unable to reactivate clinics.");
      }
      return currentSub;
    }

    const { data: upgraded, error: upgradeErr } = await admin
      .from("subscriptions")
      .update({
        clinic_limit: upgradeRequestedLimit,
        pending_clinic_limit: null,
        status: "active",
      })
      .eq("id", upgradeSubscriptionId)
      .eq("owner_user_id", user.id)
      .eq("pending_clinic_limit", upgradeRequestedLimit)
      .select("id, plan_type, clinic_limit, status, current_period_end")
      .maybeSingle();

    if (upgradeErr) {
      throw new AppError("INTERNAL_ERROR", "Unable to apply clinic tier upgrade.");
    }
    if (!upgraded) {
      // Lost a race with the webhook (or a duplicate verify): the pending
      // tier is no longer ours to apply. If the tier nevertheless reached
      // the requested limit, treat as applied; otherwise conflict.
      const { data: currentSub } = await admin
        .from("subscriptions")
        .select("id, plan_type, clinic_limit, status, current_period_end")
        .eq("id", upgradeSubscriptionId)
        .eq("owner_user_id", user.id)
        .maybeSingle();
      if (!currentSub || currentSub.clinic_limit !== upgradeRequestedLimit) {
        throw new AppError(
          "CONFLICT",
          "This upgrade has already been applied or superseded.",
        );
      }
      const { error: clinicErr } = await admin
        .from("clinics")
        .update({ status: "active" })
        .eq("subscription_id", currentSub.id)
        .eq("status", "locked");
      if (clinicErr) {
        throw new AppError("INTERNAL_ERROR", "Unable to reactivate clinics.");
      }
      return currentSub;
    }

    const { error: clinicErr } = await admin
      .from("clinics")
      .update({ status: "active" })
      .eq("subscription_id", upgraded.id)
      .eq("status", "locked");
    if (clinicErr) {
      throw new AppError("INTERNAL_ERROR", "Unable to reactivate clinics.");
    }

    return upgraded;
  }

  const planType = notes.planType as Exclude<PlanType, "trial">;
  const clinicLimit = Number(notes.clinicLimit);

  const now = new Date();
  const months = planType === "six_month" ? 6 : 1;
  const periodEnd = new Date(now);
  periodEnd.setUTCMonth(periodEnd.getUTCMonth() + months);

  const { data: existing } = await admin
    .from("subscriptions")
    .select("id")
    .eq("owner_user_id", user.id)
    .maybeSingle();

  const payload = {
    owner_user_id: user.id,
    plan_type: planType,
    clinic_limit: clinicLimit,
    pending_clinic_limit: null,
    status: "active" as const,
    current_period_start: now.toISOString(),
    current_period_end: periodEnd.toISOString(),
  };

  const { data, error } = existing
    ? await admin
        .from("subscriptions")
        .update(payload)
        .eq("id", existing.id)
        .select("id, plan_type, clinic_limit, status, current_period_end")
        .single()
    : await admin
        .from("subscriptions")
        .insert(payload)
        .select("id, plan_type, clinic_limit, status, current_period_end")
        .single();

  if (error || !data) {
    throw new AppError("INTERNAL_ERROR", "Unable to activate subscription.");
  }

  const { error: clinicErr } = await admin
    .from("clinics")
    .update({ status: "active" })
    .eq("subscription_id", data.id)
    .eq("status", "locked");
  if (clinicErr) {
    throw new AppError("INTERNAL_ERROR", "Unable to reactivate clinics.");
  }

  return data;
  } catch (err) {
    await releasePaymentRedemption(admin, paymentEventId);
    throw err;
  }
}
