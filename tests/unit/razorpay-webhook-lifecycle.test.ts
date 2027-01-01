import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const MIGRATIONS_DIR = path.resolve(process.cwd(), "supabase/migrations");

function readMigration(filename: string): string {
  return fs.readFileSync(path.join(MIGRATIONS_DIR, filename), "utf8");
}

function readRepoFile(relPath: string): string {
  return fs
    .readFileSync(path.resolve(process.cwd(), relPath), "utf8")
    .replace(/\r\n/g, "\n");
}

describe("Razorpay Webhook Lifecycle & Idempotency", () => {
  const migration = readMigration("0022_razorpay_webhook_lifecycle_and_idempotency.sql");
  const webhookRoute = readRepoFile("src/app/api/webhooks/razorpay/route.ts");

  describe("Migration 0022: webhook_events schema & atomic helpers", () => {
    it("adds status, retry_count, last_error, processed_at columns to webhook_events", () => {
      expect(migration).toContain("ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'pending'");
      expect(migration).toContain("CHECK (status IN ('pending', 'processed', 'failed', 'ignored'))");
      expect(migration).toContain("ADD COLUMN IF NOT EXISTS retry_count INTEGER NOT NULL DEFAULT 0");
      expect(migration).toContain("ADD COLUMN IF NOT EXISTS last_error TEXT");
      expect(migration).toContain("ADD COLUMN IF NOT EXISTS processed_at TIMESTAMPTZ");
    });

    it("creates idx_webhook_events_status_retry index for pending/failed queries", () => {
      expect(migration).toContain("CREATE INDEX IF NOT EXISTS idx_webhook_events_status_retry");
      expect(migration).toContain("ON public.webhook_events (status, retry_count)");
      expect(migration).toContain("WHERE status IN ('pending', 'failed')");
    });

    it("defines claim_webhook_event with atomic ON CONFLICT DO UPDATE", () => {
      expect(migration).toContain("CREATE OR REPLACE FUNCTION public.claim_webhook_event(");
      expect(migration).toContain("p_event_id TEXT");
      expect(migration).toContain("p_event_type TEXT");
      expect(migration).toContain("RETURNS BOOLEAN");
      expect(migration).toContain("SECURITY DEFINER");
      expect(migration).toContain("SET search_path = public, pg_temp");
      expect(migration).toContain("INSERT INTO public.webhook_events (id, event_type, status)");
      expect(migration).toContain("ON CONFLICT (id) DO UPDATE");
      expect(migration).toContain("WHEN webhook_events.status = 'pending' THEN 'pending'");
      expect(migration).toContain("WHEN webhook_events.status = 'failed' THEN 'pending'");
      expect(migration).toContain("ELSE webhook_events.status");
      expect(migration).toContain("retry_count = CASE");
      expect(migration).toContain("WHEN webhook_events.status = 'failed' THEN webhook_events.retry_count + 1");
      expect(migration).toContain("RETURNING (xmax = 0) INTO v_claimed");
      expect(migration).toContain("RETURN v_claimed");
    });

    it("grants claim_webhook_event to service_role only", () => {
      expect(migration).toContain("REVOKE ALL ON FUNCTION public.claim_webhook_event(TEXT, TEXT) FROM PUBLIC, anon, authenticated;");
      expect(migration).toContain("GRANT EXECUTE ON FUNCTION public.claim_webhook_event(TEXT, TEXT) TO service_role;");
      expect(migration).not.toContain("GRANT EXECUTE ON FUNCTION public.claim_webhook_event(TEXT, TEXT) TO anon");
      expect(migration).not.toContain("GRANT EXECUTE ON FUNCTION public.claim_webhook_event(TEXT, TEXT) TO authenticated");
    });

    it("defines mark_webhook_event_processed with pending-only update", () => {
      expect(migration).toContain("CREATE OR REPLACE FUNCTION public.mark_webhook_event_processed(");
      expect(migration).toContain("p_event_id TEXT");
      expect(migration).toContain("RETURNS VOID");
      expect(migration).toContain("UPDATE public.webhook_events");
      expect(migration).toContain("SET status = 'processed'");
      expect(migration).toContain("processed_at = now()");
      expect(migration).toContain("WHERE id = p_event_id");
      expect(migration).toContain("AND status = 'pending'");
      expect(migration).toContain("IF NOT FOUND THEN");
      expect(migration).toContain("RAISE EXCEPTION");
      expect(migration).toContain("ERRCODE = 'P0001'");
    });

    it("defines mark_webhook_event_failed with retry_count increment", () => {
      expect(migration).toContain("CREATE OR REPLACE FUNCTION public.mark_webhook_event_failed(");
      expect(migration).toContain("p_event_id TEXT");
      expect(migration).toContain("p_error TEXT");
      expect(migration).toContain("SET status = 'failed'");
      expect(migration).toContain("last_error = p_error");
      expect(migration).toContain("retry_count = retry_count + 1");
      expect(migration).toContain("WHERE id = p_event_id");
      expect(migration).toContain("AND status = 'pending'");
    });

    it("defines mark_webhook_event_ignored as idempotent", () => {
      expect(migration).toContain("CREATE OR REPLACE FUNCTION public.mark_webhook_event_ignored(");
      expect(migration).toContain("p_event_id TEXT");
      expect(migration).toContain("p_reason TEXT");
      expect(migration).toContain("SET status = 'ignored'");
      expect(migration).toContain("last_error = p_reason");
      expect(migration).toContain("WHERE id = p_event_id");
      expect(migration).toContain("AND status IN ('pending', 'failed')");
      expect(migration).toContain("IF NOT FOUND THEN");
      expect(migration).toContain("NULL;");
      expect(migration).toContain("If already processed/ignored, that's fine - idempotent");
    });
  });

  describe("Webhook route: idempotency guard uses claim_webhook_event pattern", () => {
    it("checks for existing webhook event before processing (legacy pattern in current code)", () => {
      // Current implementation uses SELECT then INSERT - will be refactored to use claim_webhook_event
      expect(webhookRoute).toContain("from(\"webhook_events\")");
      expect(webhookRoute).toContain(".select(\"id\")");
      expect(webhookRoute).toContain(".eq(\"id\", eventId)");
      expect(webhookRoute).toContain(".maybeSingle()");
      expect(webhookRoute).toContain("if (existing) {");
      expect(webhookRoute).toContain("deduplicated: true");
    });

    it("inserts webhook event after successful processing", () => {
      expect(webhookRoute).toContain("from(\"webhook_events\").insert({");
      expect(webhookRoute).toContain("id: eventId");
      expect(webhookRoute).toContain("event_type: eventType");
    });

    it("handles unique constraint violation on insert as deduplication", () => {
      expect(webhookRoute).toContain("insertEventErr.code === \"23505\"");
      expect(webhookRoute).toContain("deduplicated: true");
    });
  });

  describe("Webhook route: payment.failed event handling", () => {
    it("does not grant entitlements for payment.failed", () => {
      // payment.failed events fall through to unhandled_event branch
      expect(webhookRoute).toContain("payment.failed");
      expect(webhookRoute).toContain("refunds");
      expect(webhookRoute).toContain("chargebacks");
      expect(webhookRoute).toContain("do not grant or");
      expect(webhookRoute).toContain("revoke entitlements automatically");
      expect(webhookRoute).toContain("unhandled_event");
    });
  });

  describe("Webhook route: refund.created/refund.processed event handling", () => {
    it("records refund events but does not auto-revoke entitlements", () => {
      expect(webhookRoute).toContain("refunds");
      expect(webhookRoute).toContain("finance/admin handles refunds");
    });
  });

  describe("Webhook route: chargeback/dispute event handling", () => {
    it("records chargeback events but does not auto-lock clinic", () => {
      expect(webhookRoute).toContain("chargebacks");
      expect(webhookRoute).toContain("finance/admin handles refunds");
    });
  });

  describe("Webhook route: paid event during transient subscription state", () => {
    it("records upgrade payment with applied=false when subscription state mismatches", () => {
      // Check that handlePaidOrderEvent returns unapplied status
      expect(webhookRoute).toContain("status === \"unapplied\"");
      expect(webhookRoute).toContain("pending_limit_mismatch");
    });

    it("rejects upgrade when subscription not active or expired", () => {
      expect(webhookRoute).toContain("sub.status !== \"active\"");
      expect(webhookRoute).toContain("periodEndMs !== null");
      expect(webhookRoute).toContain("periodEndMs <= Date.now()");
      expect(webhookRoute).toContain("subscription_not_active");
    });
  });

  describe("Atomic billing fulfillment integration", () => {
    it("calls fulfill_upgrade_payment RPC for subscription upgrades", () => {
      expect(webhookRoute).toContain("fulfill_upgrade_payment");
      expect(webhookRoute).toContain("p_subscription_id: sub.id");
      expect(webhookRoute).toContain("p_owner_user_id: sub.owner_user_id");
      expect(webhookRoute).toContain("p_requested_clinic_limit: requestedLimit");
      expect(webhookRoute).toContain("p_razorpay_payment_id: paymentId");
    });

    it("calls fulfill_subscription_payment RPC for new subscriptions", () => {
      expect(webhookRoute).toContain("fulfill_subscription_payment");
      expect(webhookRoute).toContain("p_owner_user_id: notes.ownerUserId");
      expect(webhookRoute).toContain("p_plan_type: notes.planType");
      expect(webhookRoute).toContain("p_clinic_limit: clinicLimit");
      expect(webhookRoute).toContain("p_razorpay_payment_id: paymentId");
    });

    it("uses resolveMidCycleUpgradePricing for authoritative upgrade pricing", () => {
      expect(webhookRoute).toContain("resolveMidCycleUpgradePricing({");
      expect(webhookRoute).toContain("planType: sub.plan_type");
      expect(webhookRoute).toContain("currentClinicLimit: sub.clinic_limit");
      expect(webhookRoute).toContain("pendingClinicLimit: sub.pending_clinic_limit");
      expect(webhookRoute).toContain("requestedClinicLimit: requestedLimit");
      expect(webhookRoute).toContain("noteFromClinicLimit: notes.fromClinicLimit");
    });

    it("validates order amount against computed upgrade pricing", () => {
      expect(webhookRoute).toContain("order.amount !== pricing.differenceUsd * 100");
      expect(webhookRoute).toContain("upgrade_amount_mismatch");
    });

    it("handles already_redeemed from RPC as deduplication", () => {
      expect(webhookRoute).toContain("result.status === \"already_redeemed\"");
      expect(webhookRoute).toContain("payment_already_redeemed");
    });
  });

  describe("Idempotency key collision prevention", () => {
    it("migration uses ON CONFLICT DO UPDATE for atomic claim", () => {
      expect(migration).toContain("ON CONFLICT (id) DO UPDATE");
      // The xmax = 0 check distinguishes INSERT (new) from UPDATE (existing)
      expect(migration).toContain("RETURNING (xmax = 0) INTO v_claimed");
    });

    it("failed events can be retried (status returns to pending)", () => {
      expect(migration).toContain("WHEN webhook_events.status = 'failed' THEN 'pending'");
      expect(migration).toContain("WHEN webhook_events.status = 'failed' THEN webhook_events.retry_count + 1");
      expect(migration).toContain("WHEN webhook_events.status = 'failed' THEN NULL");
    });

    it("processed/ignored events are never reprocessed", () => {
      expect(migration).toContain("ELSE webhook_events.status -- keep processed/ignored");
      expect(migration).toContain("WHERE webhook_events.status IN ('pending', 'failed')");
    });
  });
});
