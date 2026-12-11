import { z } from "zod";
import {
  createRazorpayOrder,
  fetchRazorpayOrder,
  verifyRazorpayPaymentSignature,
} from "@/lib/razorpay/client";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";
import { MAX_CLINICS_PER_ACCOUNT } from "@/modules/contracts";
import { requireAuthenticatedUser } from "@/server/auth/session";
import { AppError } from "@/server/errors/app-error";

export type PlanType = "trial" | "monthly" | "six_month";

export interface BillingProvider {
  createSubscriptionCheckout(params: {
    ownerUserId: string;
    planType: Exclude<PlanType, "trial">;
    clinicCount: number;
    amountUsd: number;
  }): Promise<{ checkoutReference: string }>;
  createUpgradeDifferenceCheckout(params: {
    subscriptionId: string;
    differenceUsd: number;
    newClinicLimit: number;
  }): Promise<{ checkoutReference: string }>;
}

export const selectPlanSchema = z.object({
  planType: z.enum(["trial", "monthly", "six_month"]),
  clinicLimit: z.number().int().min(1).max(MAX_CLINICS_PER_ACCOUNT),
});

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

  if (planType === "monthly") {
    if (clinicCount === 1) return 59;
    if (clinicCount === 2) return 79;
    if (clinicCount === 3) return 99;
    return 110; // 4-5 clinics
  }

  // six_month
  return clinicCount === 1 ? 329 : 399;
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
  const user = await requireAuthenticatedUser();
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

  const { data, error } = await supabase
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
  const user = await requireAuthenticatedUser();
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
  const user = await requireAuthenticatedUser();
  const parsed = z
    .object({
      requestedClinicLimit: z.number().int().min(2).max(MAX_CLINICS_PER_ACCOUNT),
    })
    .parse(input);

  const supabase = await createSupabaseServerClient();
  const { data: sub, error } = await supabase
    .from("subscriptions")
    .select("id, plan_type, clinic_limit, status")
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

  await supabase
    .from("subscriptions")
    .update({ pending_clinic_limit: parsed.requestedClinicLimit })
    .eq("id", sub.id);

  return {
    ...order,
    differenceUsd,
    requestedClinicLimit: parsed.requestedClinicLimit,
  };
}

/**
 * Verifies a Razorpay order payment signature server-side and activates or
 * upgrades the owner's subscription atomically.
 */
export async function verifyAndActivateSubscriptionPayment(input: unknown) {
  const user = await requireAuthenticatedUser();
  const parsed = z
    .object({
      razorpayOrderId: z.string().min(4),
      razorpayPaymentId: z.string().min(4),
      razorpaySignature: z.string().min(10),
      planType: z.enum(["monthly", "six_month"]),
      clinicLimit: z.number().int().min(1).max(MAX_CLINICS_PER_ACCOUNT),
    })
    .parse(input);

  const valid = verifyRazorpayPaymentSignature({
    orderId: parsed.razorpayOrderId,
    paymentId: parsed.razorpayPaymentId,
    signature: parsed.razorpaySignature,
  });

  if (!valid) {
    throw new AppError(
      "UNAUTHORIZED",
      "Invalid Razorpay payment signature.",
    );
  }

  const order = await fetchRazorpayOrder(parsed.razorpayOrderId);
  const expectedAmountCents =
    getSubscriptionPriceUsd(parsed.planType, parsed.clinicLimit) * 100;

  if (
    order.currency !== "USD" ||
    order.notes?.ownerUserId !== user.id ||
    order.notes?.planType !== parsed.planType ||
    Number(order.notes?.clinicLimit) !== parsed.clinicLimit ||
    order.amount !== expectedAmountCents
  ) {
    throw new AppError(
      "FORBIDDEN",
      "Razorpay order details do not match the requested plan or owner.",
    );
  }

  const admin = createSupabaseAdminClient();
  const paymentEventId = `payment:${parsed.razorpayPaymentId}`;
  const { error: replayErr } = await admin.from("webhook_events").insert({
    id: paymentEventId,
    event_type: "payment.verified",
  });

  if (replayErr) {
    if (replayErr.code === "23505") {
      throw new AppError(
        "CONFLICT",
        "This Razorpay payment has already been redeemed.",
      );
    }
    throw new AppError("INTERNAL_ERROR", "Unable to record payment verification.");
  }

  const now = new Date();
  const months = parsed.planType === "six_month" ? 6 : 1;
  const periodEnd = new Date(now);
  periodEnd.setUTCMonth(periodEnd.getUTCMonth() + months);

  const { data: existing } = await admin
    .from("subscriptions")
    .select("id")
    .eq("owner_user_id", user.id)
    .maybeSingle();

  const payload = {
    owner_user_id: user.id,
    plan_type: parsed.planType,
    clinic_limit: parsed.clinicLimit,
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

  await admin
    .from("clinics")
    .update({ status: "active" })
    .eq("subscription_id", data.id)
    .eq("status", "locked");

  return data;
}
