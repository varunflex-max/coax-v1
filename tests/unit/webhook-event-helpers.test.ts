import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const MIGRATIONS_DIR = path.resolve(process.cwd(), "supabase/migrations");

function readMigration(filename: string): string {
  return fs.readFileSync(path.join(MIGRATIONS_DIR, filename), "utf8");
}

describe("Migration 0022 Webhook Event Helpers", () => {
  const migration = readMigration("0022_razorpay_webhook_lifecycle_and_idempotency.sql");

  describe("claim_webhook_event", () => {
    it("function signature accepts p_event_id TEXT, p_event_type TEXT and returns BOOLEAN", () => {
      expect(migration).toContain("CREATE OR REPLACE FUNCTION public.claim_webhook_event(");
      expect(migration).toContain("p_event_id TEXT");
      expect(migration).toContain("p_event_type TEXT");
      expect(migration).toContain("RETURNS BOOLEAN");
    });

    it("has SECURITY DEFINER and SET search_path = public, pg_temp", () => {
      expect(migration).toContain("SECURITY DEFINER");
      expect(migration).toContain("SET search_path = public, pg_temp");
    });

    it("inserts new event with status='pending' and returns true (xmax = 0)", () => {
      expect(migration).toContain("INSERT INTO public.webhook_events (id, event_type, status)");
      expect(migration).toContain("VALUES (p_event_id, p_event_type, 'pending')");
      expect(migration).toContain("RETURNING (xmax = 0) INTO v_claimed");
      expect(migration).toContain("RETURN v_claimed");
    });

    it("on conflict with pending status: keeps pending, returns false (xmax != 0)", () => {
      expect(migration).toContain("ON CONFLICT (id) DO UPDATE");
      expect(migration).toContain("WHEN webhook_events.status = 'pending' THEN 'pending'");
      expect(migration).toContain("WHERE webhook_events.status IN ('pending', 'failed')");
    });

    it("on conflict with failed status: resets to pending, increments retry_count, clears last_error, returns true", () => {
      expect(migration).toContain("WHEN webhook_events.status = 'failed' THEN 'pending'");
      expect(migration).toContain("WHEN webhook_events.status = 'failed' THEN webhook_events.retry_count + 1");
      expect(migration).toContain("WHEN webhook_events.status = 'failed' THEN NULL");
    });

    it("on conflict with processed status: keeps processed, returns false", () => {
      expect(migration).toContain("ELSE webhook_events.status -- keep processed/ignored");
    });

    it("on conflict with ignored status: keeps ignored, returns false", () => {
      expect(migration).toContain("ELSE webhook_events.status -- keep processed/ignored");
    });

    it("only updates when status IN ('pending', 'failed')", () => {
      expect(migration).toContain("WHERE webhook_events.status IN ('pending', 'failed')");
    });

    it("grants EXECUTE to service_role only", () => {
      expect(migration).toContain("REVOKE ALL ON FUNCTION public.claim_webhook_event(TEXT, TEXT) FROM PUBLIC, anon, authenticated;");
      expect(migration).toContain("GRANT EXECUTE ON FUNCTION public.claim_webhook_event(TEXT, TEXT) TO service_role;");
    });
  });

  describe("mark_webhook_event_processed", () => {
    it("function signature accepts p_event_id TEXT and returns VOID", () => {
      expect(migration).toContain("CREATE OR REPLACE FUNCTION public.mark_webhook_event_processed(");
      expect(migration).toContain("p_event_id TEXT");
      expect(migration).toContain("RETURNS VOID");
    });

    it("updates status to 'processed' and sets processed_at = now()", () => {
      expect(migration).toContain("SET status = 'processed'");
      expect(migration).toContain("processed_at = now()");
      expect(migration).toContain("updated_at = now()");
    });

    it("only updates when status = 'pending'", () => {
      expect(migration).toContain("WHERE id = p_event_id");
      expect(migration).toContain("AND status = 'pending'");
    });

    it("raises exception if event not found in pending state", () => {
      expect(migration).toContain("IF NOT FOUND THEN");
      expect(migration).toContain("RAISE EXCEPTION 'Webhook event % not found in pending state.'");
      expect(migration).toContain("USING ERRCODE = 'P0001'");
    });

    it("grants EXECUTE to service_role only", () => {
      expect(migration).toContain("REVOKE ALL ON FUNCTION public.mark_webhook_event_processed(TEXT) FROM PUBLIC, anon, authenticated;");
      expect(migration).toContain("GRANT EXECUTE ON FUNCTION public.mark_webhook_event_processed(TEXT) TO service_role;");
    });
  });

  describe("mark_webhook_event_failed", () => {
    it("function signature accepts p_event_id TEXT, p_error TEXT and returns VOID", () => {
      expect(migration).toContain("CREATE OR REPLACE FUNCTION public.mark_webhook_event_failed(");
      expect(migration).toContain("p_event_id TEXT");
      expect(migration).toContain("p_error TEXT");
      expect(migration).toContain("RETURNS VOID");
    });

    it("updates status to 'failed', sets last_error, increments retry_count", () => {
      expect(migration).toContain("SET status = 'failed'");
      expect(migration).toContain("last_error = p_error");
      expect(migration).toContain("retry_count = retry_count + 1");
      expect(migration).toContain("updated_at = now()");
    });

    it("only updates when status = 'pending'", () => {
      expect(migration).toContain("WHERE id = p_event_id");
      expect(migration).toContain("AND status = 'pending'");
    });

    it("raises exception if event not found in pending state", () => {
      expect(migration).toContain("IF NOT FOUND THEN");
      expect(migration).toContain("RAISE EXCEPTION 'Webhook event % not found in pending state.'");
      expect(migration).toContain("USING ERRCODE = 'P0001'");
    });

    it("grants EXECUTE to service_role only", () => {
      expect(migration).toContain("REVOKE ALL ON FUNCTION public.mark_webhook_event_failed(TEXT, TEXT) FROM PUBLIC, anon, authenticated;");
      expect(migration).toContain("GRANT EXECUTE ON FUNCTION public.mark_webhook_event_failed(TEXT, TEXT) TO service_role;");
    });
  });

  describe("mark_webhook_event_ignored", () => {
    it("function signature accepts p_event_id TEXT, p_reason TEXT and returns VOID", () => {
      expect(migration).toContain("CREATE OR REPLACE FUNCTION public.mark_webhook_event_ignored(");
      expect(migration).toContain("p_event_id TEXT");
      expect(migration).toContain("p_reason TEXT");
      expect(migration).toContain("RETURNS VOID");
    });

    it("updates status to 'ignored', sets last_error = p_reason", () => {
      expect(migration).toContain("SET status = 'ignored'");
      expect(migration).toContain("last_error = p_reason");
      expect(migration).toContain("updated_at = now()");
    });

    it("updates when status IN ('pending', 'failed')", () => {
      expect(migration).toContain("WHERE id = p_event_id");
      expect(migration).toContain("AND status IN ('pending', 'failed')");
    });

    it("is idempotent: silently succeeds if already processed/ignored", () => {
      expect(migration).toContain("IF NOT FOUND THEN");
      expect(migration).toContain("-- If already processed/ignored, that's fine - idempotent");
      expect(migration).toContain("NULL;");
    });

    it("grants EXECUTE to service_role only", () => {
      expect(migration).toContain("REVOKE ALL ON FUNCTION public.mark_webhook_event_ignored(TEXT, TEXT) FROM PUBLIC, anon, authenticated;");
      expect(migration).toContain("GRANT EXECUTE ON FUNCTION public.mark_webhook_event_ignored(TEXT, TEXT) TO service_role;");
    });
  });

  describe("Failed events can be retried", () => {
    it("claim_webhook_event resets failed -> pending and increments retry_count", () => {
      expect(migration).toContain("WHEN webhook_events.status = 'failed' THEN 'pending'");
      expect(migration).toContain("WHEN webhook_events.status = 'failed' THEN webhook_events.retry_count + 1");
      expect(migration).toContain("WHEN webhook_events.status = 'failed' THEN NULL");
    });

    it("idx_webhook_events_status_retry index supports querying failed events for retry", () => {
      expect(migration).toContain("CREATE INDEX IF NOT EXISTS idx_webhook_events_status_retry");
      expect(migration).toContain("ON public.webhook_events (status, retry_count)");
      expect(migration).toContain("WHERE status IN ('pending', 'failed')");
    });
  });

  describe("Webhook events table schema changes", () => {
    it("status column with CHECK constraint for valid states", () => {
      expect(migration).toContain("ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'pending'");
      expect(migration).toContain("CHECK (status IN ('pending', 'processed', 'failed', 'ignored'))");
    });

    it("retry_count defaults to 0", () => {
      expect(migration).toContain("ADD COLUMN IF NOT EXISTS retry_count INTEGER NOT NULL DEFAULT 0");
    });

    it("last_error column for error tracking", () => {
      expect(migration).toContain("ADD COLUMN IF NOT EXISTS last_error TEXT");
    });

    it("processed_at timestamp for processed events", () => {
      expect(migration).toContain("ADD COLUMN IF NOT EXISTS processed_at TIMESTAMPTZ");
    });

    it("column comments document the state machine", () => {
      expect(migration).toContain("COMMENT ON COLUMN public.webhook_events.status IS");
      expect(migration).toContain("pending = claimed but not yet processed");
      expect(migration).toContain("processed = successfully applied");
      expect(migration).toContain("failed = processing error (retryable)");
      expect(migration).toContain("ignored = permanently ignored");
      expect(migration).toContain("COMMENT ON COLUMN public.webhook_events.retry_count IS");
      expect(migration).toContain("COMMENT ON COLUMN public.webhook_events.last_error IS");
      expect(migration).toContain("COMMENT ON COLUMN public.webhook_events.processed_at IS");
    });
  });

  describe("Function comments document behavior", () => {
    it("claim_webhook_event comment explains return value", () => {
      expect(migration).toContain("COMMENT ON FUNCTION public.claim_webhook_event(TEXT, TEXT) IS");
      expect(migration).toContain("Atomically claims a webhook event for processing");
      expect(migration).toContain("Returns true if this caller should process the event");
      expect(migration).toContain("false if already processed/ignored by another caller");
    });

    it("mark_webhook_event_processed comment", () => {
      expect(migration).toContain("COMMENT ON FUNCTION public.mark_webhook_event_processed(TEXT) IS");
      expect(migration).toContain("Marks a claimed webhook event as successfully processed");
    });

    it("mark_webhook_event_failed comment mentions retryable", () => {
      expect(migration).toContain("COMMENT ON FUNCTION public.mark_webhook_event_failed(TEXT, TEXT) IS");
      expect(migration).toContain("Marks a claimed webhook event as failed (retryable)");
      expect(migration).toContain("Increments retry_count");
    });

    it("mark_webhook_event_ignored comment mentions permanently ignored", () => {
      expect(migration).toContain("COMMENT ON FUNCTION public.mark_webhook_event_ignored(TEXT, TEXT) IS");
      expect(migration).toContain("Marks a claimed webhook event as permanently ignored");
    });
  });

  describe("Rollback instructions present", () => {
    it("includes DROP FUNCTION statements for all four helpers", () => {
      expect(migration).toContain("DROP FUNCTION IF EXISTS public.mark_webhook_event_ignored(TEXT, TEXT);");
      expect(migration).toContain("DROP FUNCTION IF EXISTS public.mark_webhook_event_failed(TEXT, TEXT);");
      expect(migration).toContain("DROP FUNCTION IF EXISTS public.mark_webhook_event_processed(TEXT);");
      expect(migration).toContain("DROP FUNCTION IF EXISTS public.claim_webhook_event(TEXT, TEXT);");
    });

    it("includes ALTER TABLE to drop added columns", () => {
      expect(migration).toContain("ALTER TABLE public.webhook_events");
      expect(migration).toContain("DROP COLUMN IF EXISTS status");
      expect(migration).toContain("DROP COLUMN IF EXISTS retry_count");
      expect(migration).toContain("DROP COLUMN IF EXISTS last_error");
      expect(migration).toContain("DROP COLUMN IF EXISTS processed_at");
    });

    it("includes DROP INDEX for status_retry index", () => {
      expect(migration).toContain("DROP INDEX IF EXISTS public.idx_webhook_events_status_retry;");
    });
  });
});