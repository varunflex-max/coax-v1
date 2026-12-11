import { createHash } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { verifyRazorpayWebhookSignature } from "@/lib/razorpay/client";
import { getSubscriptionPriceUsd } from "@/modules/subscriptions/service";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { AppError, toErrorResponse } from "@/server/errors/app-error";
import { logApiEvent } from "@/server/logging/api-logger";

export async function POST(request: NextRequest) {
  const startedAt = Date.now();
  try {
    const rawBody = await request.text();
    const signature = request.headers.get("x-razorpay-signature");

    if (!verifyRazorpayWebhookSignature({ rawBody, signatureHeader: signature })) {
      throw new AppError("UNAUTHORIZED", "Invalid Razorpay webhook signature.");
    }

    let payload: {
      event?: string;
      payload?: {
        subscription?: { entity?: { id?: string; status?: string } };
        order?: {
          entity?: {
            amount?: number;
            currency?: string;
            notes?: {
              subscriptionId?: string;
              requestedClinicLimit?: string;
              ownerUserId?: string;
              planType?: string;
              clinicLimit?: string;
            };
          };
        };
        payment?: {
          entity?: {
            amount?: number;
            currency?: string;
            notes?: {
              subscriptionId?: string;
              requestedClinicLimit?: string;
              ownerUserId?: string;
              planType?: string;
              clinicLimit?: string;
            };
          };
        };
      };
    };
    try {
      payload = JSON.parse(rawBody);
    } catch {
      throw new AppError("VALIDATION_ERROR", "Malformed Razorpay webhook JSON.");
    }
    const eventType = payload.event ?? "unknown";
    const eventId =
      request.headers.get("x-razorpay-event-id") ??
      `${eventType}:${createHash("sha256").update(rawBody).digest("hex")}`;

    const admin = createSupabaseAdminClient();

    // Idempotency guard against duplicate webhook deliveries
    const { data: existing } = await admin
      .from("webhook_events")
      .select("id")
      .eq("id", eventId)
      .maybeSingle();

    if (existing) {
      return NextResponse.json({ ok: true, deduplicated: true });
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

    const subId = payload.payload?.subscription?.entity?.id;
    if (subId) {
      const nextStatus =
        eventType === "subscription.activated" ||
        eventType === "subscription.charged"
          ? "active"
          : eventType === "subscription.halted"
            ? "past_due"
            : eventType === "subscription.cancelled"
              ? "cancelled"
              : null;

      if (nextStatus) {
        const { data: updatedSub } = await admin
          .from("subscriptions")
          .update({ status: nextStatus })
          .eq("razorpay_subscription_id", subId)
          .select("id")
          .maybeSingle();

        // Sync non-suspended clinics when subscription is cancelled or reactivated
        if (updatedSub?.id) {
          if (nextStatus === "cancelled") {
            await admin
              .from("clinics")
              .update({ status: "locked" })
              .eq("subscription_id", updatedSub.id)
              .eq("status", "active");
          } else if (nextStatus === "active") {
            await admin
              .from("clinics")
              .update({ status: "active" })
              .eq("subscription_id", updatedSub.id)
              .eq("status", "locked");
          }
        }
      }
    }

    // Handle order.paid / payment.captured for mid-cycle tier upgrades or initial checkouts
    const upgradeNotes =
      payload.payload?.order?.entity?.notes ??
      payload.payload?.payment?.entity?.notes;
    if (eventType === "order.paid" || eventType === "payment.captured") {
      if (upgradeNotes?.subscriptionId && upgradeNotes.requestedClinicLimit) {
        const nextLimit = Number(upgradeNotes.requestedClinicLimit);
        if (Number.isInteger(nextLimit) && nextLimit >= 1 && nextLimit <= 5) {
          await admin
            .from("subscriptions")
            .update({
              clinic_limit: nextLimit,
              pending_clinic_limit: null,
              status: "active",
            })
            .eq("id", upgradeNotes.subscriptionId);
        }
      } else if (
        upgradeNotes?.ownerUserId &&
        (upgradeNotes.planType === "monthly" ||
          upgradeNotes.planType === "six_month") &&
        upgradeNotes.clinicLimit
      ) {
        const limit = Number(upgradeNotes.clinicLimit);
        const entity =
          payload.payload?.order?.entity ?? payload.payload?.payment?.entity;
        const expectedCents =
          Number.isInteger(limit) && limit >= 1 && limit <= 5
            ? getSubscriptionPriceUsd(upgradeNotes.planType, limit) * 100
            : -1;
        if (
          expectedCents > 0 &&
          entity?.currency === "USD" &&
          entity?.amount === expectedCents
        ) {
          const now = new Date();
          const periodEnd = new Date(now);
          periodEnd.setUTCMonth(
            periodEnd.getUTCMonth() +
              (upgradeNotes.planType === "six_month" ? 6 : 1),
          );
          const { data: existingSub } = await admin
            .from("subscriptions")
            .select("id")
            .eq("owner_user_id", upgradeNotes.ownerUserId)
            .maybeSingle();

          const subPayload = {
            owner_user_id: upgradeNotes.ownerUserId,
            plan_type: upgradeNotes.planType,
            clinic_limit: limit,
            pending_clinic_limit: null,
            status: "active" as const,
            current_period_start: now.toISOString(),
            current_period_end: periodEnd.toISOString(),
          };
          if (existingSub) {
            await admin
              .from("subscriptions")
              .update(subPayload)
              .eq("id", existingSub.id);
          } else {
            await admin.from("subscriptions").insert(subPayload);
          }
        }
      }
    }

    logApiEvent({
      endpoint: "/api/webhooks/razorpay",
      method: "POST",
      status: 200,
      durationMs: Date.now() - startedAt,
      eventId,
    });

    return NextResponse.json({ ok: true, received: eventType });
  } catch (err) {
    return toErrorResponse(err);
  }
}
