import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  fetchRazorpayOrder,
  verifyRazorpayWebhookSignature,
} from "@/lib/razorpay/client";
import { MAX_CLINICS_PER_ACCOUNT } from "@/modules/contracts";
import {
  getSubscriptionPriceUsd,
  reactivateLockedClinics,
  resolveMidCycleUpgradePricing,
} from "@/modules/subscriptions/service";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { AppError, toErrorResponse } from "@/server/errors/app-error";
import { logApiEvent } from "@/server/logging/api-logger";

interface RazorpayWebhookNotes {
  subscriptionId?: string;
  requestedClinicLimit?: string;
  fromClinicLimit?: string;
  ownerUserId?: string;
  planType?: string;
  clinicLimit?: string;
}

interface RazorpayOrderEntity {
  id?: string;
  amount?: number;
  currency?: string;
  status?: string;
  notes?: RazorpayWebhookNotes;
}

interface RazorpayPaymentEntity {
  id?: string;
  order_id?: string;
  amount?: number;
  currency?: string;
  status?: string;
  notes?: RazorpayWebhookNotes;
}

interface RazorpaySubscriptionEntity {
  id?: string;
  status?: string;
}

interface RazorpayWebhookPayload {
  event?: string;
  payload?: {
    subscription?: { entity?: RazorpaySubscriptionEntity };
    order?: { entity?: RazorpayOrderEntity };
    payment?: { entity?: RazorpayPaymentEntity };
  };
}

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

async function handleSubscriptionEvent(
  admin: AdminClient,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  adminAny: any,
  eventType: string,
  payload: RazorpayWebhookPayload,
): Promise<Record<string, unknown>> {
  const subId = payload.payload?.subscription?.entity?.id;
  if (!subId) return { ignored: true };

  const nextStatus =
    eventType === "subscription.activated" || eventType === "subscription.charged"
      ? "active"
      : eventType === "subscription.halted"
        ? "past_due"
        : eventType === "subscription.cancelled"
          ? "cancelled"
          : null;

  if (!nextStatus) return { ignored: true };

  // COAX V1 does not create Razorpay Subscriptions API objects. If such events
  // are ever subscribed, guard transitions so a stale event cannot reactivate
  // a cancelled subscription or move one backwards.
  let updateQuery = adminAny
    .from("subscriptions")
    .update({ status: nextStatus })
    .eq("razorpay_subscription_id", subId);

  if (nextStatus === "active") {
    updateQuery = updateQuery.neq("status", "cancelled");
  } else if (nextStatus === "past_due") {
    updateQuery = updateQuery.in("status", ["trialing", "active", "past_due"]);
  }

  const { data: updatedSub, error: updateErr } = await updateQuery
    .select("id")
    .maybeSingle();

  if (updateErr) {
    throw new AppError("INTERNAL_ERROR", "Unable to update subscription status.");
  }

  if (updatedSub?.id) {
    if (nextStatus === "cancelled") {
      const { error: lockErr } = await adminAny
        .from("clinics")
        .update({ status: "locked" })
        .eq("subscription_id", updatedSub.id)
        .eq("status", "active");
      if (lockErr) {
        throw new AppError("INTERNAL_ERROR", "Unable to lock clinics.");
      }
    } else if (nextStatus === "active") {
      await reactivateLockedClinics(admin, updatedSub.id);
    }
  }

  return { subscriptionStatus: nextStatus };
}

/**
 * Applies a paid order event using the same authoritative validation rules as
 * the direct checkout verification path. Notes are never trusted on their own:
 * the order is re-fetched from Razorpay and amount/currency/ownership/tier are
 * checked before any entitlement write.
 */
async function handlePaidOrderEvent(
  admin: AdminClient,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  adminAny: any,
  eventType: string,
  payload: RazorpayWebhookPayload,
): Promise<Record<string, unknown>> {
  const orderEntity = payload.payload?.order?.entity;
  const paymentEntity = payload.payload?.payment?.entity;
  const orderId =
    eventType === "order.paid"
      ? orderEntity?.id ?? paymentEntity?.order_id
      : paymentEntity?.order_id ?? orderEntity?.id;

  if (!orderId) return { ignored: true, reason: "missing_order_id" };

  // Every paid order event must carry the Razorpay payment id: it is the
  // redemption marker key and durable payments key. Without it we cannot
  // guarantee idempotency, so refuse to apply an unkeyed entitlement.
  const paymentId = paymentEntity?.id;
  if (!paymentId) {
    return { ignored: true, reason: "missing_payment_id" };
  }

  const order = await fetchRazorpayOrder(orderId);

  if (order.currency !== "USD") {
    return { ignored: true, reason: "currency_mismatch" };
  }
  if (order.status !== "paid") {
    // Allow Razorpay retries if the order status has not settled yet.
    throw new AppError("CONFLICT", "Razorpay order is not marked paid yet.");
  }

  if (paymentEntity) {
    if (
      paymentEntity.order_id &&
      paymentEntity.order_id !== order.id
    ) {
      return { ignored: true, reason: "payment_order_mismatch" };
    }
    if (
      paymentEntity.amount !== undefined &&
      paymentEntity.amount !== order.amount
    ) {
      return { ignored: true, reason: "payment_amount_mismatch" };
    }
    if (
      paymentEntity.currency !== undefined &&
      paymentEntity.currency !== "USD"
    ) {
      return { ignored: true, reason: "payment_currency_mismatch" };
    }
    if (
      paymentEntity.status !== undefined &&
      paymentEntity.status !== "captured"
    ) {
      return { ignored: true, reason: "payment_not_captured" };
    }
  }

  const notes = order.notes ?? {};

  if (notes.subscriptionId) {
    const requestedLimit = notes.requestedClinicLimit
      ? Number(notes.requestedClinicLimit)
      : NaN;

    if (
      !Number.isInteger(requestedLimit) ||
      requestedLimit < 2 ||
      requestedLimit > MAX_CLINICS_PER_ACCOUNT
    ) {
      return { ignored: true, reason: "invalid_upgrade_limit" };
    }

    const { data: sub, error: subErr } = await adminAny
      .from("subscriptions")
      .select(
        "id, owner_user_id, plan_type, clinic_limit, pending_clinic_limit, status, current_period_end",
      )
      .eq("id", notes.subscriptionId)
      .maybeSingle();

    if (subErr) {
      throw new AppError("INTERNAL_ERROR", "Unable to load subscription.");
    }
    if (!sub) return { ignored: true, reason: "subscription_not_found" };
    if (sub.plan_type !== "monthly" && sub.plan_type !== "six_month") {
      return { ignored: true, reason: "not_a_paid_plan" };
    }
    const periodEndMs = sub.current_period_end
      ? Date.parse(sub.current_period_end as string)
      : null;
    if (
      sub.status !== "active" ||
      (periodEndMs !== null && !Number.isNaN(periodEndMs) && periodEndMs <= Date.now())
    ) {
      return { ignored: true, reason: "subscription_not_active" };
    }
    // Authoritative pricing: use the current clinic_limit when the pending
    // tier matches; otherwise re-price from the order's fromClinicLimit note
    // so duplicate/superseded paid orders can still be validated and recorded
    // for reconciliation (RPC returns unapplied instead of dropping them).
    const pricing = resolveMidCycleUpgradePricing({
      planType: sub.plan_type,
      currentClinicLimit: sub.clinic_limit,
      pendingClinicLimit: sub.pending_clinic_limit,
      requestedClinicLimit: requestedLimit,
      noteFromClinicLimit: notes.fromClinicLimit,
    });
    if (!pricing.ok) {
      if (
        pricing.reason === "pending_limit_mismatch" ||
        pricing.reason === "missing_from_limit"
      ) {
        return { ignored: true, reason: "pending_limit_mismatch" };
      }
      return { ignored: true, reason: "upgrade_amount_mismatch" };
    }

    if (order.amount !== pricing.differenceUsd * 100) {
      return { ignored: true, reason: "upgrade_amount_mismatch" };
    }

    const { data: rpcData, error: rpcErr } = await adminAny.rpc(
      "fulfill_upgrade_payment",
      {
        p_subscription_id: sub.id,
        p_owner_user_id: sub.owner_user_id as string,
        p_requested_clinic_limit: requestedLimit,
        p_razorpay_order_id: order.id ?? orderId,
        p_razorpay_payment_id: paymentId,
        p_amount_cents: order.amount,
      },
    );
    if (rpcErr) {
      throw new AppError(
        "INTERNAL_ERROR",
        "Unable to finalize subscription payment.",
      );
    }
    const result = rpcData as {
      status?: string;
      reason?: string;
      subscription?: unknown;
    } | null;
    if (!result || typeof result !== "object") {
      throw new AppError(
        "INTERNAL_ERROR",
        "Unable to finalize subscription payment.",
      );
    }
    if (result.status === "already_redeemed") {
      return { ignored: true, reason: "payment_already_redeemed" };
    }
    if (result.status === "unapplied") {
      return {
        ignored: true,
        reason:
          typeof result.reason === "string"
            ? result.reason
            : "pending_limit_mismatch",
      };
    }
    if (result.status !== "applied") {
      throw new AppError(
        "INTERNAL_ERROR",
        "Unable to finalize subscription payment.",
      );
    }
    return { applied: "upgrade" };
  }

  if (
    notes.ownerUserId &&
    (notes.planType === "monthly" || notes.planType === "six_month") &&
    notes.clinicLimit
  ) {
    const clinicLimit = Number(notes.clinicLimit);
    if (
      !Number.isInteger(clinicLimit) ||
      clinicLimit < 1 ||
      clinicLimit > MAX_CLINICS_PER_ACCOUNT
    ) {
      return { ignored: true, reason: "invalid_plan_limit" };
    }

    const expectedCents = getSubscriptionPriceUsd(
      notes.planType,
      clinicLimit,
    ) * 100;
    if (order.amount !== expectedCents) {
      return { ignored: true, reason: "plan_amount_mismatch" };
    }

    const { data: owner, error: ownerErr } = await admin
      .from("profiles")
      .select("id")
      .eq("id", notes.ownerUserId)
      .maybeSingle();
    if (ownerErr) {
      throw new AppError("INTERNAL_ERROR", "Unable to load subscription owner.");
    }
    if (!owner) return { ignored: true, reason: "owner_not_found" };

    const { data: rpcData, error: rpcErr } = await adminAny.rpc(
      "fulfill_subscription_payment",
      {
        p_owner_user_id: notes.ownerUserId,
        p_plan_type: notes.planType,
        p_clinic_limit: clinicLimit,
        p_razorpay_order_id: order.id ?? orderId,
        p_razorpay_payment_id: paymentId,
        p_amount_cents: order.amount,
      },
    );
    if (rpcErr) {
      throw new AppError(
        "INTERNAL_ERROR",
        "Unable to finalize subscription payment.",
      );
    }
    const result = rpcData as {
      status?: string;
      subscription?: unknown;
    } | null;
    if (!result || typeof result !== "object") {
      throw new AppError(
        "INTERNAL_ERROR",
        "Unable to finalize subscription payment.",
      );
    }
    if (result.status === "already_redeemed") {
      return { ignored: true, reason: "payment_already_redeemed" };
    }
    if (result.status !== "applied") {
      throw new AppError(
        "INTERNAL_ERROR",
        "Unable to finalize subscription payment.",
      );
    }
    return { applied: "subscription" };
  }

  return { ignored: true, reason: "unrecognized_order_notes" };
}

export async function POST(request: NextRequest) {
  const startedAt = Date.now();
  try {
    const rawBody = await request.text();
    const signature = request.headers.get("x-razorpay-signature");

    if (!verifyRazorpayWebhookSignature({ rawBody, signatureHeader: signature })) {
      throw new AppError("UNAUTHORIZED", "Invalid Razorpay webhook signature.");
    }

    let payload: RazorpayWebhookPayload;
    try {
      payload = JSON.parse(rawBody) as RazorpayWebhookPayload;
    } catch {
      throw new AppError("VALIDATION_ERROR", "Malformed Razorpay webhook JSON.");
    }

    const eventType = payload.event ?? "unknown";
    const eventId =
      request.headers.get("x-razorpay-event-id") ??
      `${eventType}:${createHash("sha256").update(rawBody).digest("hex")}`;

    const admin = createSupabaseAdminClient();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const adminAny = admin as any;

    // Atomic idempotency: claim the event for processing.
    // Returns TRUE if newly inserted OR transitioned from 'failed' -> 'pending'.
    // Returns FALSE if already 'pending', 'processed', or 'ignored'.
    const { data: claimed, error: claimErr } = await adminAny.rpc("claim_webhook_event", {
      p_event_id: eventId,
      p_event_type: eventType,
    });
    if (claimErr) {
      throw new AppError("INTERNAL_ERROR", "Unable to claim webhook event.");
    }
    if (!claimed) {
      // Already processed/ignored by another delivery — deduplicate.
      return NextResponse.json({ ok: true, deduplicated: true });
    }

    let outcome: Record<string, unknown> = { ignored: true, reason: "unhandled_event" };
    let markStatus: "processed" | "failed" | "ignored" = "processed";
    let markError: string | null = null;
    try {
      if (eventType.startsWith("subscription.")) {
        outcome = await handleSubscriptionEvent(admin, adminAny, eventType, payload);
      } else if (eventType === "order.paid" || eventType === "payment.captured") {
        outcome = await handlePaidOrderEvent(admin, adminAny, eventType, payload);
      } else {
        // payment.failed, refunds, chargebacks and other events do not grant or
        // revoke entitlements automatically in V1; finance/admin handles refunds
        // manually via the runbook. Record the event and return 2xx.
        outcome = { ignored: true, reason: "unhandled_event" };
        markStatus = "ignored";
      }
    } catch (err) {
      // Processing failed — mark event as failed so Razorpay retry can re-claim.
      markStatus = "failed";
      markError = err instanceof Error ? err.message : "Unknown processing error";
      throw err; // Re-throw to trigger error response, but event stays 'pending' for retry
    } finally {
      // Record final status (processed/failed/ignored) for claimed event.
      try {
        if (markStatus === "processed") {
          await adminAny.rpc("mark_webhook_event_processed", { p_event_id: eventId });
        } else if (markStatus === "failed") {
          await adminAny.rpc("mark_webhook_event_failed", { p_event_id: eventId, p_error: markError ?? "Unknown error" });
        } else if (markStatus === "ignored") {
          await adminAny.rpc("mark_webhook_event_ignored", { p_event_id: eventId, p_reason: outcome.reason ?? "unhandled_event" });
        }
      } catch {
        // Best-effort status update; claim_webhook_event allows retry on failure.
      }
    }

    logApiEvent({
      endpoint: "/api/webhooks/razorpay",
      method: "POST",
      status: 200,
      durationMs: Date.now() - startedAt,
      eventId,
    });

    return NextResponse.json({ ok: true, received: eventType, ...outcome });
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/webhooks/razorpay",
      method: "POST",
    });
  }
}
