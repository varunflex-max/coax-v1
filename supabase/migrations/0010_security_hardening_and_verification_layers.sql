-- ============================================================================
-- COAX V1 — Migration 0010: Security Hardening & Verification Layers
-- ============================================================================
-- 1. Restricts SECURITY DEFINER RPCs to the minimum required API roles and
--    bounds rate-limiter inputs (fixes anon-callable check_rate_limit).
-- 2. Adds versioned legal documents, append-only consent/acceptance history,
--    and append-only account security events.
-- 3. Adds clinic/organization verification status and review metadata with
--    column-level update guardrails.
-- 4. Enables RLS on every new table. No clinical data is added or exposed.

-- ----------------------------------------------------------------------------
-- 1. Function privilege hardening
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.check_rate_limit(
  p_key TEXT,
  p_max_requests INTEGER DEFAULT 10,
  p_window_ms INTEGER DEFAULT 60000
)
RETURNS TABLE(allowed BOOLEAN, remaining INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := now();
  v_key TEXT := left(COALESCE(p_key, ''), 200);
  -- Clamp caller-supplied knobs so a direct RPC call can never request an
  -- unbounded window/limit. Server callers stay within these bounds.
  v_max INTEGER := LEAST(GREATEST(COALESCE(p_max_requests, 10), 1), 100000);
  v_window_ms INTEGER := LEAST(GREATEST(COALESCE(p_window_ms, 60000), 1000), 86400000);
  v_reset TIMESTAMPTZ := v_now + (v_window_ms || ' milliseconds')::INTERVAL;
  v_count INTEGER;
BEGIN
  IF v_key = '' THEN
    RAISE EXCEPTION 'rate limit key is required';
  END IF;

  INSERT INTO public.rate_limits (key, request_count, window_reset_at)
  VALUES (v_key, 1, v_reset)
  ON CONFLICT (key) DO UPDATE
    SET request_count = CASE
          WHEN public.rate_limits.window_reset_at <= v_now THEN 1
          ELSE public.rate_limits.request_count + 1
        END,
        window_reset_at = CASE
          WHEN public.rate_limits.window_reset_at <= v_now THEN v_reset
          ELSE public.rate_limits.window_reset_at
        END
  RETURNING request_count INTO v_count;

  IF v_count > v_max THEN
    RETURN QUERY SELECT FALSE, 0;
  ELSE
    RETURN QUERY SELECT TRUE, GREATEST(0, v_max - v_count);
  END IF;
END;
$$;

-- check_rate_limit and cleanup_webhook_events are server-only helpers. The
-- earlier migrations relied on Postgres' default PUBLIC execute grant, which
-- exposes them through PostgREST to anon/authenticated callers.
REVOKE ALL ON FUNCTION public.check_rate_limit(TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_rate_limit(TEXT, INTEGER, INTEGER) TO service_role;

REVOKE ALL ON FUNCTION public.cleanup_webhook_events() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_webhook_events() TO service_role;

-- Trigger-only functions never need client execute privileges.
REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_clinic_sensitive_columns() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_patient_portal_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.prevent_audit_log_mutation() FROM PUBLIC, anon, authenticated;

-- RLS helper functions are invoked by policies under the caller's role, so
-- they must be executable by API roles. Grant them explicitly rather than via
-- the implicit PUBLIC default.
REVOKE ALL ON FUNCTION public.auth_has_clinic_role(UUID, public.clinic_role[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.auth_has_clinic_role(UUID, public.clinic_role[])
  TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.auth_is_platform_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.auth_is_platform_admin()
  TO anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. Legal document registry, acceptance history & account security events
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.legal_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doc_type TEXT NOT NULL CHECK (doc_type IN ('terms', 'privacy', 'cookie')),
  version TEXT NOT NULL CHECK (version ~ '^[0-9]+(\.[0-9]+)*$'),
  effective_date DATE NOT NULL,
  is_current BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (doc_type, version)
);

INSERT INTO public.legal_documents (doc_type, version, effective_date, is_current)
VALUES
  ('terms', '1.0', DATE '2026-12-20', true),
  ('privacy', '1.0', DATE '2026-12-20', true),
  ('cookie', '1.0', DATE '2026-12-20', true)
ON CONFLICT (doc_type, version) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.legal_acceptances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  clinic_id UUID REFERENCES public.clinics(id) ON DELETE SET NULL,
  doc_type TEXT NOT NULL CHECK (doc_type IN ('terms', 'privacy', 'cookie')),
  doc_version TEXT NOT NULL,
  content_hash TEXT NOT NULL CHECK (content_hash ~ '^[0-9a-f]{64}$'),
  context TEXT NOT NULL CHECK (context IN ('signup', 'onboarding', 'checkout', 'cookie_banner', 'staff_onboarding', 'account')),
  ip_hash TEXT CHECK (ip_hash IS NULL OR ip_hash ~ '^[0-9a-f]{64}$'),
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_legal_acceptances_user_type_accepted
  ON public.legal_acceptances (user_id, doc_type, accepted_at DESC);

CREATE TABLE IF NOT EXISTS public.account_security_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN (
    'legal.accepted',
    'legal.consent_recorded',
    'step_up.granted',
    'step_up.failed',
    'email.verification_resent',
    'mfa.enrolled',
    'mfa.unenrolled'
  )),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_account_security_events_user_created
  ON public.account_security_events (user_id, created_at DESC);

-- Append-only guard for the new compliance/security history tables.
CREATE OR REPLACE FUNCTION public.prevent_append_only_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'This table is append-only; UPDATE and DELETE are prohibited.';
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_append_only_mutation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_legal_acceptances_append_only ON public.legal_acceptances;
CREATE TRIGGER trg_legal_acceptances_append_only
  BEFORE UPDATE OR DELETE ON public.legal_acceptances
  FOR EACH ROW EXECUTE FUNCTION public.prevent_append_only_mutation();

DROP TRIGGER IF EXISTS trg_account_security_events_append_only ON public.account_security_events;
CREATE TRIGGER trg_account_security_events_append_only
  BEFORE UPDATE OR DELETE ON public.account_security_events
  FOR EACH ROW EXECUTE FUNCTION public.prevent_append_only_mutation();

REVOKE UPDATE, DELETE ON public.legal_acceptances FROM anon, authenticated;
REVOKE UPDATE, DELETE ON public.account_security_events FROM anon, authenticated;

ALTER TABLE public.legal_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.legal_acceptances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_security_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS legal_documents_public_read ON public.legal_documents;
CREATE POLICY legal_documents_public_read ON public.legal_documents
  FOR SELECT USING (true);

DROP POLICY IF EXISTS legal_acceptances_own_read ON public.legal_acceptances;
CREATE POLICY legal_acceptances_own_read ON public.legal_acceptances
  FOR SELECT USING (user_id = auth.uid() OR public.auth_is_platform_admin());

DROP POLICY IF EXISTS account_security_events_own_read ON public.account_security_events;
CREATE POLICY account_security_events_own_read ON public.account_security_events
  FOR SELECT USING (user_id = auth.uid());

-- No INSERT/UPDATE/DELETE policies on legal_acceptances or
-- account_security_events: writes happen only through verified server routes
-- using the service-role client.

-- ----------------------------------------------------------------------------
-- 3. Clinic / organization verification layer
-- ----------------------------------------------------------------------------
ALTER TABLE public.clinics
  ADD COLUMN IF NOT EXISTS verification_status TEXT NOT NULL DEFAULT 'unverified'
    CHECK (verification_status IN ('unverified', 'pending', 'verified', 'rejected')),
  ADD COLUMN IF NOT EXISTS legal_business_name TEXT,
  ADD COLUMN IF NOT EXISTS registration_number TEXT,
  ADD COLUMN IF NOT EXISTS verification_submitted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS verification_reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS verification_reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS verification_notes TEXT;

-- Extend the clinic column guard: owners/managers may submit their business
-- details for review, but only the Platform Administrator (or service_role)
-- may record a verification decision.
CREATE OR REPLACE FUNCTION public.guard_clinic_sensitive_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  -- service_role requests have no end-user JWT (auth.uid() IS NULL)
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF NOT public.auth_has_clinic_role(OLD.id, ARRAY['owner']::public.clinic_role[]) THEN
    IF NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id
       OR NEW.subscription_id IS DISTINCT FROM OLD.subscription_id
       OR NEW.deleted_at IS DISTINCT FROM OLD.deleted_at THEN
      RAISE EXCEPTION 'Only Clinic Owner may modify ownership, subscription, or deletion state.';
    END IF;

    IF NEW.status IS DISTINCT FROM OLD.status AND NOT public.auth_is_platform_admin() THEN
      RAISE EXCEPTION 'Only Clinic Owner or Platform Admin may change clinic status.';
    END IF;
  END IF;

  IF NOT public.auth_is_platform_admin() THEN
    IF NEW.verification_reviewed_at IS DISTINCT FROM OLD.verification_reviewed_at
       OR NEW.verification_reviewed_by IS DISTINCT FROM OLD.verification_reviewed_by
       OR NEW.verification_notes IS DISTINCT FROM OLD.verification_notes
       OR NEW.verification_status IS DISTINCT FROM OLD.verification_status
          AND NEW.verification_status NOT IN ('unverified', 'pending')
       OR NEW.verification_status IS DISTINCT FROM OLD.verification_status
          AND NOT (
            public.auth_has_clinic_role(OLD.id, ARRAY['owner', 'manager']::public.clinic_role[])
          ) THEN
      RAISE EXCEPTION 'Only the Platform Administrator may record a clinic verification decision.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_clinic_sensitive_columns() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_clinic_sensitive_columns ON public.clinics;
CREATE TRIGGER trg_guard_clinic_sensitive_columns
  BEFORE UPDATE ON public.clinics
  FOR EACH ROW EXECUTE FUNCTION public.guard_clinic_sensitive_columns();
