import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  fetchRazorpayOrder,
  verifyRazorpayWebhookSignature,
} from "@/lib/razorpay/client";
import {
  calculateMidCycleUpgradeUsd,
  getSubscriptionPriceUsd,
} from "@/modules/subscriptions/service";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { AppError, toErrorResponse } from "@/server/errors/app-error";
import { logApiEvent } from "@/server/logging/api-logger";

interface RazorpayWebhookNotes {
  subscriptionId?: string;
  requestedClinicLimit?: string;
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
  let updateQuery = admin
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
      const { error: lockErr } = await admin
        .from("clinics")
        .update({ status: "locked" })
        .eq("subscription_id", updatedSub.id)
        .eq("status", "active");
      if (lockErr) {
        throw new AppError("INTERNAL_ERROR", "Unable to lock clinics.");
      }
    } else if (nextStatus === "active") {
      const { error: unlockErr } = await admin
        .from("clinics")
        .update({ status: "active" })
        .eq("subscription_id", updatedSub.id)
        .eq("status", "locked");
      if (unlockErr) {
        throw new AppError("INTERNAL_ERROR", "Unable to reactivate clinics.");
      }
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
      requestedLimit > 5
    ) {
      return { ignored: true, reason: "invalid_upgrade_limit" };
    }

    const { data: sub, error: subErr } = await admin
      .from("subscriptions")
      .select(
        "id, owner_user_id, plan_type, clinic_limit, pending_clinic_limit, status",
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
    if (sub.pending_clinic_limit !== requestedLimit) {
      return { ignored: true, reason: "pending_limit_mismatch" };
    }

    const differenceUsd = calculateMidCycleUpgradeUsd({
      planType: sub.plan_type,
      currentClinicLimit: sub.clinic_limit,
      requestedClinicLimit: requestedLimit,
    });

    if (differenceUsd <= 0 || order.amount !== differenceUsd * 100) {
      return { ignored: true, reason: "upgrade_amount_mismatch" };
    }

    const { data: upgraded, error: upgradeErr } = await admin
      .from("subscriptions")
      .update({
        clinic_limit: requestedLimit,
        pending_clinic_limit: null,
        status: "active",
      })
      .eq("id", sub.id)
      .eq("pending_clinic_limit", requestedLimit)
      .select("id")
      .maybeSingle();

    if (upgradeErr) {
      throw new AppError("INTERNAL_ERROR", "Unable to apply clinic tier upgrade.");
    }
    if (!upgraded) {
      return { ignored: true, reason: "upgrade_already_applied" };
    }

    const { error: unlockErr } = await admin
      .from("clinics")
      .update({ status: "active" })
      .eq("subscription_id", upgraded.id)
      .eq("status", "locked");
    if (unlockErr) {
      throw new AppError("INTERNAL_ERROR", "Unable to reactivate clinics.");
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
      clinicLimit > 5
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

    const now = new Date();
    const periodEnd = new Date(now);
    periodEnd.setUTCMonth(
      periodEnd.getUTCMonth() + (notes.planType === "six_month" ? 6 : 1),
    );

    const { data: existingSub, error: existingSubErr } = await admin
      .from("subscriptions")
      .select("id")
      .eq("owner_user_id", notes.ownerUserId)
      .maybeSingle();
    if (existingSubErr) {
      throw new AppError("INTERNAL_ERROR", "Unable to load subscription.");
    }

    const subPayload = {
      owner_user_id: notes.ownerUserId,
      plan_type: notes.planType,
      clinic_limit: clinicLimit,
      pending_clinic_limit: null,
      status: "active" as const,
      current_period_start: now.toISOString(),
      current_period_end: periodEnd.toISOString(),
    };

    const writeResult = existingSub
      ? await admin
          .from("subscriptions")
          .update(subPayload)
          .eq("id", existingSub.id)
          .select("id")
          .single()
      : await admin
          .from("subscriptions")
          .insert(subPayload)
          .select("id")
          .single();

    if (writeResult.error || !writeResult.data) {
      throw new AppError("INTERNAL_ERROR", "Unable to activate subscription.");
    }

    const { error: unlockErr } = await admin
      .from("clinics")
      .update({ status: "active" })
      .eq("subscription_id", writeResult.data.id)
      .eq("status", "locked");
    if (unlockErr) {
      throw new AppError("INTERNAL_ERROR", "Unable to reactivate clinics.");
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

    // Idempotency guard against already-completed duplicate deliveries.
    // The event is recorded only after processing succeeds, so a transient
    // failure leaves no terminal row and Razorpay's retry can apply it.
    const { data: existing, error: existingErr } = await admin
      .from("webhook_events")
      .select("id")
      .eq("id", eventId)
      .maybeSingle();
    if (existingErr) {
      throw new AppError("INTERNAL_ERROR", "Unable to check webhook event.");
    }
    if (existing) {
      return NextResponse.json({ ok: true, deduplicated: true });
    }

    let outcome: Record<string, unknown>;
    if (eventType.startsWith("subscription.")) {
      outcome = await handleSubscriptionEvent(admin, eventType, payload);
    } else if (eventType === "order.paid" || eventType === "payment.captured") {
      outcome = await handlePaidOrderEvent(admin, eventType, payload);
    } else {
      // payment.failed, refunds, chargebacks and other events do not grant or
      // revoke entitlements automatically in V1; finance/admin handles refunds
      // manually via the runbook. Record the event and return 2xx.
      outcome = { ignored: true, reason: "unhandled_event" };
    }

    const { error: insertEventErr } = await admin.from("webhook_events").insert({
      id: eventId,
      event_type: eventType,
    });

    if (insertEventErr) {
      if (insertEventErr.code === "23505") {
        return NextResponse.json({ ok: true, deduplicated: true });
      }
      throw new AppError("INTERNAL_ERROR", "Unable to record webhook event.");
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
