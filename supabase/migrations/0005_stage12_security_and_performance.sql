-- ============================================================================
-- COAX V1 — Migration 0005: Stage 12 Audit Immutability & Composite Indexes
-- ============================================================================

-- 1. Enforce database-level append-only immutability on clinic_activity_logs
--    Note: A PostgreSQL trigger + privilege revocation blocks all application roles
--    (anon, authenticated, and accidental service_role updates/deletes), though a
--    superuser/DBA with direct DDL access can still alter triggers.
CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RAISE EXCEPTION 'clinic_activity_logs is append-only; UPDATE and DELETE are prohibited.';
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_audit_log_update ON public.clinic_activity_logs;
CREATE TRIGGER trg_prevent_audit_log_update
  BEFORE UPDATE ON public.clinic_activity_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_mutation();

DROP TRIGGER IF EXISTS trg_prevent_audit_log_delete ON public.clinic_activity_logs;
CREATE TRIGGER trg_prevent_audit_log_delete
  BEFORE DELETE ON public.clinic_activity_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_mutation();

REVOKE UPDATE, DELETE ON public.clinic_activity_logs FROM anon, authenticated;

-- 2. Targeted composite indexes for multi-tenant scheduling, queues, and staff codes
CREATE INDEX IF NOT EXISTS idx_appointments_clinic_status_starts
  ON public.appointments(clinic_id, status, starts_at);

CREATE INDEX IF NOT EXISTS idx_schedule_requests_clinic_status_starts
  ON public.schedule_change_requests(clinic_id, status, starts_at);

CREATE INDEX IF NOT EXISTS idx_dentist_schedules_lookup
  ON public.dentist_schedules(clinic_id, day_of_week, is_active);

CREATE INDEX IF NOT EXISTS idx_staff_codes_clinic_created
  ON public.staff_registration_codes(clinic_id, created_at DESC);
