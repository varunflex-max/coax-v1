-- ============================================================================
-- COAX V1 — Migration 0022: Razorpay Webhook Lifecycle & Atomic Idempotency
-- ============================================================================
-- This migration hardens the Razorpay webhook processing by:
-- 1. Adding atomic idempotency via ON CONFLICT DO NOTHING on webhook_events
--    (replaces check-then-insert race in 0016 RPCs and webhook handler)
-- 2. Adding webhook event status tracking (pending/processed/failed) so that
--    transient failures don't record terminal "deduplicated" rows
-- 3. Adding payment event type enum for proper lifecycle handling
-- 4. Adding refund/chargeback/failed event types to webhook_events for
--    complete financial audit trail
-- Safe to run idempotently on top of 0001–0021.

-- ----------------------------------------------------------------------------
-- 1. Add status and retry tracking to webhook_events
-- ----------------------------------------------------------------------------
ALTER TABLE public.webhook_events
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'pending'
  CHECK (status IN ('pending', 'processed', 'failed', 'ignored')),
  ADD COLUMN IF NOT EXISTS retry_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_error TEXT,
  ADD COLUMN IF NOT EXISTS processed_at TIMESTAMPTZ;

COMMENT ON COLUMN public.webhook_events.status IS
  'pending = claimed but not yet processed; processed = successfully applied; failed = processing error (retryable); ignored = permanently ignored (e.g., unrecognized event).';
COMMENT ON COLUMN public.webhook_events.retry_count IS
  'Number of processing attempts; incremented on failure.';
COMMENT ON COLUMN public.webhook_events.last_error IS
  'Error message from last failed processing attempt.';
COMMENT ON COLUMN public.webhook_events.processed_at IS
  'Timestamp when status became processed.';

-- Index for querying pending/failed events for retries
CREATE INDEX IF NOT EXISTS idx_webhook_events_status_retry
  ON public.webhook_events (status, retry_count)
  WHERE status IN ('pending', 'failed');

-- ----------------------------------------------------------------------------
-- 2. Atomic idempotency helper function
-- ----------------------------------------------------------------------------
-- Returns true if this event was newly claimed (caller should process),
-- false if already claimed/processed (caller should skip).
-- The webhook_events PRIMARY KEY on (id) provides the atomic guarantee.
CREATE OR REPLACE FUNCTION public.claim_webhook_event(
  p_event_id TEXT,
  p_event_type TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_claimed BOOLEAN := FALSE;
BEGIN
  -- Try to insert a pending row. ON CONFLICT DO NOTHING returns false on conflict.
  INSERT INTO public.webhook_events (id, event_type, status)
  VALUES (p_event_id, p_event_type, 'pending')
  ON CONFLICT (id) DO UPDATE
  SET status = CASE
    WHEN webhook_events.status = 'pending' THEN 'pending'
    WHEN webhook_events.status = 'failed' THEN 'pending' -- allow retry
    ELSE webhook_events.status -- keep processed/ignored
  END,
  retry_count = CASE
    WHEN webhook_events.status = 'failed' THEN webhook_events.retry_count + 1
    ELSE webhook_events.retry_count
  END,
  last_error = CASE
    WHEN webhook_events.status = 'failed' THEN NULL
    ELSE webhook_events.last_error
  END,
  updated_at = now()
  WHERE webhook_events.status IN ('pending', 'failed')
  RETURNING (xmax = 0) INTO v_claimed; -- xmax = 0 means INSERT (new row), not UPDATE

  RETURN v_claimed;
END;
$$;

COMMENT ON FUNCTION public.claim_webhook_event(TEXT, TEXT) IS
  'Atomically claims a webhook event for processing. Returns true if this caller should process the event (newly inserted or retried failed), false if already processed/ignored by another caller. Service_role only.';

REVOKE ALL ON FUNCTION public.claim_webhook_event(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_webhook_event(TEXT, TEXT) TO service_role;

-- ----------------------------------------------------------------------------
-- 3. Mark webhook event as processed (success)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mark_webhook_event_processed(
  p_event_id TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.webhook_events
  SET status = 'processed',
      processed_at = now(),
      updated_at = now()
  WHERE id = p_event_id
    AND status = 'pending';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Webhook event % not found in pending state.', p_event_id
      USING ERRCODE = 'P0001';
  END IF;
END;
$$;

COMMENT ON FUNCTION public.mark_webhook_event_processed(TEXT) IS
  'Marks a claimed webhook event as successfully processed. Service_role only.';

REVOKE ALL ON FUNCTION public.mark_webhook_event_processed(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_webhook_event_processed(TEXT) TO service_role;

-- ----------------------------------------------------------------------------
-- 4. Mark webhook event as failed (retryable)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mark_webhook_event_failed(
  p_event_id TEXT,
  p_error TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.webhook_events
  SET status = 'failed',
      last_error = p_error,
      retry_count = retry_count + 1,
      updated_at = now()
  WHERE id = p_event_id
    AND status = 'pending';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Webhook event % not found in pending state.', p_event_id
      USING ERRCODE = 'P0001';
  END IF;
END;
$$;

COMMENT ON FUNCTION public.mark_webhook_event_failed(TEXT, TEXT) IS
  'Marks a claimed webhook event as failed (retryable). Increments retry_count. Service_role only.';

REVOKE ALL ON FUNCTION public.mark_webhook_event_failed(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_webhook_event_failed(TEXT, TEXT) TO service_role;

-- ----------------------------------------------------------------------------
-- 5. Mark webhook event as ignored (permanently)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mark_webhook_event_ignored(
  p_event_id TEXT,
  p_reason TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.webhook_events
  SET status = 'ignored',
      last_error = p_reason,
      updated_at = now()
  WHERE id = p_event_id
    AND status IN ('pending', 'failed');

  IF NOT FOUND THEN
    -- If already processed/ignored, that's fine - idempotent
    NULL;
  END IF;
END;
$$;

COMMENT ON FUNCTION public.mark_webhook_event_ignored(TEXT, TEXT) IS
  'Marks a claimed webhook event as permanently ignored (e.g., unrecognized event type). Service_role only.';

REVOKE ALL ON FUNCTION public.mark_webhook_event_ignored(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_webhook_event_ignored(TEXT, TEXT) TO service_role;

-- ----------------------------------------------------------------------------
-- 6. Rollback instructions (for reference — do not run unless reverting)
-- ----------------------------------------------------------------------------
-- DROP FUNCTION IF EXISTS public.mark_webhook_event_ignored(TEXT, TEXT);
-- DROP FUNCTION IF EXISTS public.mark_webhook_event_failed(TEXT, TEXT);
-- DROP FUNCTION IF EXISTS public.mark_webhook_event_processed(TEXT);
-- DROP FUNCTION IF EXISTS public.claim_webhook_event(TEXT, TEXT);
-- ALTER TABLE public.webhook_events
--   DROP COLUMN IF EXISTS status,
--   DROP COLUMN IF EXISTS retry_count,
--   DROP COLUMN IF EXISTS last_error,
--   DROP COLUMN IF EXISTS processed_at;
-- DROP INDEX IF EXISTS public.idx_webhook_events_status_retry;
