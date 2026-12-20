"use client";

import { openRazorpayCheckout } from "@/lib/razorpay/checkout";

/**
 * Shared browser flow for COAX USD subscriptions.
 *
 * Order: create order on the server -> open Razorpay Checkout -> send the
 * signed payment result back to the server for verification. Entitlements only
 * change once the server verifies the signature, so a closed modal or a failed
 * payment never grants access.
 */

export interface ActivatedSubscription {
  id: string;
  plan_type: string;
  clinic_limit: number;
  status: string;
  current_period_end: string | null;
}

interface CheckoutOrderResponse {
  ok: boolean;
  data?: {
    orderId: string;
    keyId: string;
    amountCents: number;
    currency: string;
    amountUsd?: number;
    differenceUsd?: number;
    planType?: "monthly" | "six_month";
    clinicLimit?: number;
    requestedClinicLimit?: number;
  };
  error?: { message?: string };
}

async function postOwnerAction(body: Record<string, unknown>) {
  const res = await fetch("/api/onboarding/owner", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => null)) as
    | CheckoutOrderResponse
    | null;

  if (!json) {
    throw new Error("The billing server returned an unreadable response.");
  }
  if (!json.ok) {
    throw new Error(json.error?.message ?? "Billing request failed.");
  }
  return json;
}

async function openAndVerify(params: {
  order: NonNullable<CheckoutOrderResponse["data"]>;
  description: string;
  prefillEmail?: string;
}): Promise<ActivatedSubscription> {
  const { order } = params;

  const payment = await openRazorpayCheckout({
    keyId: order.keyId,
    orderId: order.orderId,
    amountCents: order.amountCents,
    currency: order.currency,
    description: params.description,
    prefillEmail: params.prefillEmail,
  });

  const verified = await postOwnerAction({
    action: "verify_payment",
    razorpayOrderId: payment.razorpay_order_id,
    razorpayPaymentId: payment.razorpay_payment_id,
    razorpaySignature: payment.razorpay_signature,
  });

  if (!verified.data) {
    throw new Error("Payment was verified but the plan could not be activated.");
  }
  return verified.data as unknown as ActivatedSubscription;
}

/** Buys (or renews) a paid monthly/six-month plan for a clinic count. */
export async function startPaidSubscriptionFlow(
  planType: "monthly" | "six_month",
  clinicLimit: number,
  prefillEmail?: string,
  options?: { acceptTerms?: boolean },
): Promise<ActivatedSubscription> {
  const created = await postOwnerAction({
    action: "create_checkout",
    planType,
    clinicLimit,
    acceptTerms: options?.acceptTerms === true,
  });
  if (!created.data) {
    throw new Error("Unable to create a checkout order.");
  }

  return openAndVerify({
    order: created.data,
    description: `${planType === "monthly" ? "1-Month" : "6-Month"} plan · ${clinicLimit} clinic${
      clinicLimit > 1 ? "s" : ""
    }`,
    prefillEmail,
  });
}

/** Pays the mid-cycle difference to raise the clinic allowance. */
export async function upgradeClinicTierFlow(
  requestedClinicLimit: number,
  prefillEmail?: string,
  options?: { acceptTerms?: boolean },
): Promise<ActivatedSubscription> {
  const created = await postOwnerAction({
    action: "upgrade_tier",
    requestedClinicLimit,
    acceptTerms: options?.acceptTerms === true,
  });
  if (!created.data) {
    throw new Error("Unable to create an upgrade order.");
  }

  return openAndVerify({
    order: created.data,
    description: `Clinic tier upgrade to ${requestedClinicLimit} clinics`,
    prefillEmail,
  });
}
