-- ============================================================================
-- COAX V1 — Migration 0011: Security Audit Remediation Hardening
-- ============================================================================
-- Addresses audit findings:
--   SEC-001: Guard public.profiles.is_platform_admin against self-escalation.
--   SEC-002: Restrict public/cross-tenant reads of internal public.clinics cols.
--   SEC-006: Allow account deletion (profiles DELETE) without breaking
--            append-only immutability on legal_acceptances /
--            account_security_events.
--   SEC-010: Separate clinic-submitted verification_applicant_notes from admin
--            verification_notes.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- SEC-001: Prevent self-escalation to Platform Administrator
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_profile_sensitive_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  -- service_role / DBA requests have no end-user JWT (auth.uid() IS NULL).
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.is_platform_admin IS DISTINCT FROM OLD.is_platform_admin THEN
    RAISE EXCEPTION 'Only server administrators may modify platform admin status.';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_profile_sensitive_columns() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_profile_sensitive_columns ON public.profiles;
CREATE TRIGGER trg_guard_profile_sensitive_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_sensitive_columns();

REVOKE UPDATE (is_platform_admin) ON public.profiles FROM anon, authenticated;

-- ----------------------------------------------------------------------------
-- SEC-002: Restrict internal clinic columns from anon and cross-tenant reads
-- ----------------------------------------------------------------------------
-- Replace broad public SELECT policy with anon-only row access + explicit
-- column-level GRANT for anon, and add owner SELECT policy for authenticated
-- INSERT ... RETURNING flows before clinic_memberships is created.
DROP POLICY IF EXISTS clinics_public_read_active ON public.clinics;
CREATE POLICY clinics_public_read_active ON public.clinics
  FOR SELECT TO anon
  USING (status = 'active' AND deleted_at IS NULL);

DROP POLICY IF EXISTS clinics_owner_read ON public.clinics;
CREATE POLICY clinics_owner_read ON public.clinics
  FOR SELECT TO authenticated
  USING (owner_user_id = auth.uid() AND deleted_at IS NULL);

-- Column-level restriction for anon: only public website profile columns.
REVOKE SELECT ON public.clinics FROM anon;
GRANT SELECT (
  id,
  name,
  slug,
  timezone,
  email,
  phone,
  address,
  status,
  created_at,
  updated_at
) ON public.clinics TO anon;

-- ----------------------------------------------------------------------------
-- SEC-006: Compatible account deletion with append-only compliance history
-- ----------------------------------------------------------------------------
-- legal_acceptances keeps anonymized compliance rows when a user is deleted
-- (user_id set to NULL); account_security_events cascades cleanly on parent
-- profiles deletion while still blocking direct UPDATE/DELETE.
ALTER TABLE public.legal_acceptances
  ALTER COLUMN user_id DROP NOT NULL;

ALTER TABLE public.legal_acceptances
  DROP CONSTRAINT IF EXISTS legal_acceptances_user_id_fkey;
ALTER TABLE public.legal_acceptances
  ADD CONSTRAINT legal_acceptances_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.prevent_legal_acceptance_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  -- Allow FK ON DELETE SET NULL cascade when the parent profile is removed.
  IF TG_OP = 'UPDATE'
     AND pg_trigger_depth() > 1
     AND OLD.user_id IS NOT NULL
     AND NEW.user_id IS NULL
     AND NEW.doc_type = OLD.doc_type
     AND NEW.doc_version = OLD.doc_version
     AND NEW.content_hash = OLD.content_hash
     AND NEW.context = OLD.context
     AND NEW.accepted_at = OLD.accepted_at THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'This table is append-only; UPDATE and DELETE are prohibited.';
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_legal_acceptance_mutation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_legal_acceptances_append_only ON public.legal_acceptances;
CREATE TRIGGER trg_legal_acceptances_append_only
  BEFORE UPDATE OR DELETE ON public.legal_acceptances
  FOR EACH ROW EXECUTE FUNCTION public.prevent_legal_acceptance_mutation();

CREATE OR REPLACE FUNCTION public.prevent_account_security_event_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  -- Allow FK ON DELETE CASCADE when the parent profile is removed.
  IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 THEN
    RETURN OLD;
  END IF;

  RAISE EXCEPTION 'This table is append-only; UPDATE and DELETE are prohibited.';
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_account_security_event_mutation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_account_security_events_append_only ON public.account_security_events;
CREATE TRIGGER trg_account_security_events_append_only
  BEFORE UPDATE OR DELETE ON public.account_security_events
  FOR EACH ROW EXECUTE FUNCTION public.prevent_account_security_event_mutation();

-- ----------------------------------------------------------------------------
-- SEC-010: Separate clinic-submitted verification notes from admin review notes
-- ----------------------------------------------------------------------------
ALTER TABLE public.clinics
  ADD COLUMN IF NOT EXISTS verification_applicant_notes TEXT;
