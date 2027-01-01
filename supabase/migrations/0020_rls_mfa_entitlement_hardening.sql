-- ============================================================================
-- COAX V1 — Migration 0020: RLS MFA, Email Verification & Entitlement Hardening
-- ============================================================================
-- This migration hardens Row Level Security by enforcing:
--   1. MFA assurance level (AAL2) when user has enrolled MFA factors
--   2. Email confirmation requirement (email_confirmed_at IS NOT NULL)
--   3. Active clinic subscription entitlement (blocks direct PostgREST JWT bypass)
--   4. Strict patient portal RLS isolation (removes portal_user_id update path)
--
-- Background (from C-03, H-11):
--   - API layer enforces AAL2, email verification, subscription locks
--   - Database RLS did not — browser with Supabase JWT could call PostgREST directly
--   - Portal users could edit identity fields (full_name, email, phone, DOB) directly
--   - Expired trial/subscription still worked via direct PostgREST
--   - This migration closes those gaps at the database boundary
--
-- Safe to run idempotently on top of 0001–0019.

-- ============================================================================
-- 1. New helper: Check if current session is at AAL2 (MFA verified)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.auth_is_aal2()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT (
    current_setting('request.jwt.claims', true)::jsonb ->> 'aal'
  ) = 'aal2';
$$;

REVOKE ALL ON FUNCTION public.auth_is_aal2() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.auth_is_aal2() TO anon, authenticated, service_role;

-- ============================================================================
-- 2. New helper: Check if current user has confirmed email
-- ============================================================================
CREATE OR REPLACE FUNCTION public.auth_email_confirmed()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT (
    current_setting('request.jwt.claims', true)::jsonb ->> 'email_confirmed_at'
  ) IS NOT NULL;
$$;

REVOKE ALL ON FUNCTION public.auth_email_confirmed() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.auth_email_confirmed() TO anon, authenticated, service_role;

-- ============================================================================
-- 3. Hardened auth_has_clinic_role with MFA, email, entitlement checks
-- ============================================================================
-- Adds to existing checks (from 0015, 0017):
--   - MFA: If user has any verified TOTP factor, require AAL2
--   - Email: Require email_confirmed_at IS NOT NULL
--   - Entitlement: Require clinic subscription not locked/expired
--   - Owner exception preserved: clinic owner retains access during 30-day export window
CREATE OR REPLACE FUNCTION public.auth_has_clinic_role(
  target_clinic_id UUID,
  allowed_roles public.clinic_role[]
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.clinic_memberships cm
    JOIN public.clinics c ON c.id = cm.clinic_id
    LEFT JOIN public.subscriptions s ON s.id = c.subscription_id
    LEFT JOIN public.profiles p ON p.id = cm.user_id
    WHERE cm.clinic_id = target_clinic_id
      AND cm.user_id = auth.uid()
      AND cm.status = 'active'
      AND c.deleted_at IS NULL
      -- Owner exception: only the clinic's own owner may still see a
      -- locked/suspended clinic (export window + billing management). Staff
      -- (manager, receptionist, dentist, etc.) remain limited to active clinics.
      AND (c.status = 'active' OR c.owner_user_id = auth.uid())
      -- MFA enforcement: if user has any verified TOTP factor, require AAL2
      AND (
        NOT EXISTS (
          SELECT 1 FROM auth.mfa_factors mf
          WHERE mf.user_id = auth.uid()
            AND mf.factor_type = 'totp'
            AND mf.status = 'verified'
        )
        OR public.auth_is_aal2()
      )
      -- Email confirmation enforcement
      AND public.auth_email_confirmed()
      -- Entitlement enforcement: subscription must not be in a locked state
      -- (status = 'active' OR status = 'trialing' with trial not expired)
      AND (
        s.id IS NULL
        OR (
          s.status IN ('active', 'trialing')
          AND (
            s.status = 'active'
            OR (s.status = 'trialing' AND s.trial_ends_at > now())
          )
        )
        OR c.owner_user_id = auth.uid() -- owner exception for export window
      )
      AND cm.roles && allowed_roles
  );
$$;

REVOKE ALL ON FUNCTION public.auth_has_clinic_role(UUID, public.clinic_role[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.auth_has_clinic_role(UUID, public.clinic_role[])
  TO anon, authenticated, service_role;

-- ============================================================================
-- 4. Hardened auth_is_platform_admin with MFA & email checks
-- ============================================================================
CREATE OR REPLACE FUNCTION public.auth_is_platform_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.is_platform_admin = TRUE
  )
  -- Platform admin also requires MFA and confirmed email
  AND public.auth_is_aal2()
  AND public.auth_email_confirmed();
$$;

REVOKE ALL ON FUNCTION public.auth_is_platform_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.auth_is_platform_admin() TO anon, authenticated, service_role;

-- ============================================================================
-- 5. Patient Portal RLS Hardening (H-11)
-- ============================================================================
-- Problem: portal_user_id = auth.uid() branch in UPDATE policy allowed
-- patients to directly PATCH identity fields (full_name, email, phone, DOB)
-- via PostgREST, bypassing API validation, optimistic lock, and audit.
-- Fix: Remove portal_user_id from UPDATE policy; portal writes go through
-- narrowly scoped server endpoint instead. Keep SELECT for portal users.

-- Drop and recreate patients_staff_or_portal_update without portal_user_id branch
DROP POLICY IF EXISTS patients_staff_or_portal_update ON public.patients;

CREATE POLICY patients_staff_update ON public.patients
  FOR UPDATE USING (
    public.auth_has_clinic_role(
      clinic_id,
      ARRAY['owner','manager','receptionist','dentist']::public.clinic_role[]
    )
  )
  WITH CHECK (
    public.auth_has_clinic_role(
      clinic_id,
      ARRAY['owner','manager','receptionist','dentist']::public.clinic_role[]
    )
  );

-- Portal SELECT remains (patients can still view their own record via portal_user_id)
-- No change needed to patients_staff_read — it already allows portal_user_id = auth.uid()

-- ============================================================================
-- 6. Storage: Ensure patient-documents policies use hardened helper
-- ============================================================================
-- Migration 0019 already updated storage policies to use auth_has_clinic_role.
-- Since we've hardened that function, storage policies automatically inherit
-- the MFA, email, and entitlement checks. No further action needed here.

-- ============================================================================
-- 7. Clinical Visits: Already blocked for receptionist/platform admin
-- ============================================================================
-- Migration 0003 already restricts clinical_visits to clinical roles only.
-- The hardened auth_has_clinic_role now also enforces MFA/email/entitlement
-- for those clinical roles automatically.

-- ============================================================================
-- Rollback (for reference — do not run unless reverting)
-- ============================================================================
-- DROP FUNCTION IF EXISTS public.auth_is_aal2();
-- DROP FUNCTION IF EXISTS public.auth_email_confirmed();
-- -- Revert auth_has_clinic_role to 0017 version:
-- CREATE OR REPLACE FUNCTION public.auth_has_clinic_role(
--   target_clinic_id UUID,
--   allowed_roles public.clinic_role[]
-- )
-- RETURNS BOOLEAN
-- LANGUAGE sql
-- STABLE
-- SECURITY DEFINER
-- SET search_path = public, pg_temp
-- AS $$
--   SELECT EXISTS (
--     SELECT 1
--     FROM public.clinic_memberships cm
--     JOIN public.clinics c ON c.id = cm.clinic_id
--     WHERE cm.clinic_id = target_clinic_id
--       AND cm.user_id = auth.uid()
--       AND cm.status = 'active'
--       AND c.deleted_at IS NULL
--       AND (c.status = 'active' OR c.owner_user_id = auth.uid())
--       AND cm.roles && allowed_roles
--   );
-- $$;
-- -- Revert auth_is_platform_admin to 0015 version:
-- CREATE OR REPLACE FUNCTION public.auth_is_platform_admin()
-- RETURNS BOOLEAN
-- LANGUAGE sql
-- STABLE
-- SECURITY DEFINER
-- SET search_path = public, pg_temp
-- AS $$
--   SELECT EXISTS (
--     SELECT 1
--     FROM public.profiles p
--     WHERE p.id = auth.uid()
--       AND p.is_platform_admin = TRUE
--   );
-- $$;
-- -- Recreate portal UPDATE policy with portal_user_id branch:
-- DROP POLICY IF EXISTS patients_staff_update ON public.patients;
-- CREATE POLICY patients_staff_or_portal_update ON public.patients
--   FOR UPDATE USING (
--     public.auth_has_clinic_role(
--       clinic_id,
--       ARRAY['owner','manager','receptionist','dentist']::public.clinic_role[]
--     )
--     OR portal_user_id = auth.uid()
--   )
--   WITH CHECK (
--     public.auth_has_clinic_role(
--       clinic_id,
--       ARRAY['owner','manager','receptionist','dentist']::public.clinic_role[]
--     )
--     OR portal_user_id = auth.uid()
--   );