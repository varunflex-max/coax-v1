-- ============================================================================
-- COAX V1 — Migration 0023: Fix append-only trigger to allow FK NULL transition
-- ============================================================================
-- Fixes M-06 part 2: The BEFORE UPDATE trigger on clinic_activity_logs blocks
-- account/clinic deletion because FK actor_user_id ON DELETE SET NULL fires an
-- UPDATE that the trigger rejects.
-- Fix: Allow UPDATE only when actor_user_id transitions from non-NULL to NULL
-- (the FK SET NULL case). All other UPDATEs remain blocked.
-- Safe to run idempotently on top of 0001-0022.

-- Replace the mutation prevention function to allow actor_user_id NULL transition
CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    -- Allow ONLY the FK ON DELETE SET NULL transition:
    -- actor_user_id changes from a UUID to NULL, and no other column changes.
    IF OLD.actor_user_id IS NOT NULL
       AND NEW.actor_user_id IS NULL
       AND OLD.clinic_id = NEW.clinic_id
       AND OLD.action = NEW.action
       AND OLD.entity_type = NEW.entity_type
       AND OLD.entity_id IS NOT DISTINCT FROM NEW.entity_id
       AND OLD.summary = NEW.summary
       AND OLD.created_at = NEW.created_at
    THEN
      RETURN NEW;
    END IF;
  END IF;

  RAISE EXCEPTION 'clinic_activity_logs is append-only; UPDATE and DELETE are prohibited.';
END;
$$;

-- Triggers remain the same (already exist from 0005)
DROP TRIGGER IF EXISTS trg_prevent_audit_log_update ON public.clinic_activity_logs;
CREATE TRIGGER trg_prevent_audit_log_update
  BEFORE UPDATE ON public.clinic_activity_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_mutation();

DROP TRIGGER IF EXISTS trg_prevent_audit_log_delete ON public.clinic_activity_logs;
CREATE TRIGGER trg_prevent_audit_log_delete
  BEFORE DELETE ON public.clinic_activity_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_mutation();

REVOKE UPDATE, DELETE ON public.clinic_activity_logs FROM anon, authenticated;

-- ============================================================================
-- Rollback (for reference — do not run unless reverting)
-- ============================================================================
-- CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
-- RETURNS TRIGGER
-- LANGUAGE plpgsql
-- SECURITY DEFINER
-- SET search_path = public
-- AS $$
-- BEGIN
--   RAISE EXCEPTION 'clinic_activity_logs is append-only; UPDATE and DELETE are prohibited.';
-- END;
-- $$;
