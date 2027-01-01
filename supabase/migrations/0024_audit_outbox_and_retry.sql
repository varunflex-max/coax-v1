-- ============================================================================
-- COAX V1 — Migration 0024: Audit Outbox Table for Failed Event Retry
-- ============================================================================
-- Fixes M-06 part 1: Mandatory audit events (clinic_activity_logs,
-- account_security_events) must not fail silently. On direct insert failure,
-- events are written to audit_outbox for async retry with alerting.
-- Safe to run idempotently on top of 0001-0023.

-- 1. Outbox table for failed audit events
CREATE TABLE IF NOT EXISTS public.audit_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  target_table TEXT NOT NULL CHECK (target_table IN ('clinic_activity_logs', 'account_security_events')),
  payload JSONB NOT NULL,
  error_code TEXT,
  error_message TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_attempt_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_audit_outbox_pending
  ON public.audit_outbox (created_at)
  WHERE resolved_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_audit_outbox_target
  ON public.audit_outbox (target_table, resolved_at);

-- 2. Append-only guard for outbox (only INSERT allowed for clients)
CREATE OR REPLACE FUNCTION public.prevent_audit_outbox_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'audit_outbox is append-only; UPDATE and DELETE are prohibited.';
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_outbox_append_only ON public.audit_outbox;
CREATE TRIGGER trg_audit_outbox_append_only
  BEFORE UPDATE OR DELETE ON public.audit_outbox
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_outbox_mutation();

REVOKE UPDATE, DELETE ON public.audit_outbox FROM anon, authenticated;
GRANT SELECT ON public.audit_outbox TO authenticated;

-- 3. Function to enqueue failed audit event to outbox
CREATE OR REPLACE FUNCTION public.enqueue_audit_outbox(
  p_target_table TEXT,
  p_payload JSONB,
  p_error_code TEXT,
  p_error_message TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_id UUID;
BEGIN
  INSERT INTO public.audit_outbox (target_table, payload, error_code, error_message)
  VALUES (p_target_table, p_payload, p_error_code, p_error_message)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.enqueue_audit_outbox(TEXT, JSONB, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_audit_outbox(TEXT, JSONB, TEXT, TEXT) TO service_role;

-- 4. Function to retry pending outbox events (call via pg_cron)
CREATE OR REPLACE FUNCTION public.retry_audit_outbox(
  p_max_attempts INTEGER DEFAULT 5,
  p_batch_size INTEGER DEFAULT 100
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_processed INTEGER := 0;
  v_row RECORD;
  v_admin_client RECORD;
BEGIN
  FOR v_row IN
    SELECT id, target_table, payload, attempts
    FROM public.audit_outbox
    WHERE resolved_at IS NULL
      AND attempts < p_max_attempts
    ORDER BY created_at
    LIMIT p_batch_size
  LOOP
    BEGIN
      IF v_row.target_table = 'clinic_activity_logs' THEN
        INSERT INTO public.clinic_activity_logs (
          clinic_id, actor_user_id, action, entity_type, entity_id, summary
        ) VALUES (
          (v_row.payload->>'clinic_id')::UUID,
          NULLIF(v_row.payload->>'actor_user_id', '')::UUID,
          v_row.payload->>'action',
          v_row.payload->>'entity_type',
          NULLIF(v_row.payload->>'entity_id', '')::UUID,
          v_row.payload->>'summary'
        );
      ELSIF v_row.target_table = 'account_security_events' THEN
        INSERT INTO public.account_security_events (
          user_id, event_type, metadata
        ) VALUES (
          (v_row.payload->>'user_id')::UUID,
          v_row.payload->>'event_type',
          (v_row.payload->>'metadata')::JSONB
        );
      END IF;

      UPDATE public.audit_outbox
      SET resolved_at = now()
      WHERE id = v_row.id;

      v_processed := v_processed + 1;
    EXCEPTION WHEN OTHERS THEN
      UPDATE public.audit_outbox
      SET attempts = attempts + 1,
          last_attempt_at = now(),
          error_code = SQLSTATE,
          error_message = SQLERRM
      WHERE id = v_row.id;
    END;
  END LOOP;

  RETURN v_processed;
END;
$$;

REVOKE ALL ON FUNCTION public.retry_audit_outbox(INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.retry_audit_outbox(INTEGER, INTEGER) TO service_role;

-- 5. Schedule retry job every 5 minutes (requires pg_cron)
DO $$
BEGIN
  PERFORM cron.unschedule('audit-outbox-retry');
EXCEPTION WHEN undefined_function THEN
  NULL;
END $$;

DO $$
BEGIN
  PERFORM cron.schedule('audit-outbox-retry', '*/5 * * * *', 'SELECT public.retry_audit_outbox(5, 100);');
EXCEPTION WHEN undefined_function THEN
  NULL;
END $$;

-- ============================================================================
-- Rollback (for reference — do not run unless reverting)
-- ============================================================================
-- SELECT cron.unschedule('audit-outbox-retry');
-- DROP FUNCTION IF EXISTS public.retry_audit_outbox(INTEGER, INTEGER);
-- DROP FUNCTION IF EXISTS public.enqueue_audit_outbox(TEXT, JSONB, TEXT, TEXT);
-- DROP TRIGGER IF EXISTS trg_audit_outbox_append_only ON public.audit_outbox;
-- DROP TABLE IF EXISTS public.audit_outbox;
