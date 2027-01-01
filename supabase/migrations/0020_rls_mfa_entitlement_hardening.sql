-- ============================================================================
-- COAX V1 — Migration 0020: RLS MFA, Email Verification & Entitlement Hardening
-- ============================================================================
-- This migration hardens Row Level Security by enforcing:
--   1. MFA assurance level (AAL2) when user has enrolled MFA factors
--   2. Email confirmation requirement (email_confirmed_at IS NOT NULL)
--   3. Active clinic subscription entitlement (blocks direct PostgREST JWT bypass)
--   4. Strict patient portal RLS isolation (removes portal_user_id update path)
--   5. Clinic sensitive columns (status, subscription_id) protected from owner via PostgREST
--      — billing mutations are server-side/service-role only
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
  SELECT COALESCE((NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'aal') = 'aal2', false);
$$;

REVOKE ALL ON FUNCTION public.auth_is_aal2() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.auth_is_aal2() TO anon, authenticated, service_role;

-- ============================================================================
-- 2. New helper: Check if current user has confirmed email (strict boolean)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.auth_email_confirmed()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM auth.users
    WHERE id = auth.uid()
      AND email_confirmed_at IS NOT NULL
  );
$$;

REVOKE ALL ON FUNCTION public.auth_email_confirmed() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.auth_email_confirmed() TO anon, authenticated, service_role;

-- ============================================================================
-- 3. Scoped helper: auth_has_clinic_role_scoped (3 args, NO DEFAULT)
--    Fail-closed entitlement check with clean parentheses around s.status condition.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.auth_has_clinic_role_scoped(
  target_clinic_id UUID,
  allowed_roles public.clinic_role[],
  p_allow_owner_exception BOOLEAN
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
    WHERE cm.clinic_id = target_clinic_id
      AND cm.user_id = auth.uid()
      AND cm.status = 'active'
      AND c.deleted_at IS NULL
      -- Owner exception: only the clinic's own owner may still see a
      -- locked/suspended clinic (export window + billing management). Staff
      -- (manager, receptionist, dentist, etc.) remain limited to active clinics.
      AND (
        c.status = 'active'
        OR (p_allow_owner_exception AND c.owner_user_id = auth.uid())
      )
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
      -- Clinics without a subscription row (s.id IS NULL) now fail closed.
      AND (
        s.status IN ('active', 'trialing')
        AND (
          s.status = 'active'
          OR (s.status = 'trialing' AND s.trial_ends_at > now())
        )
        OR (p_allow_owner_exception AND c.owner_user_id = auth.uid())
      )
      AND cm.roles && allowed_roles
  );
$$;

REVOKE ALL ON FUNCTION public.auth_has_clinic_role_scoped(UUID, public.clinic_role[], BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.auth_has_clinic_role_scoped(UUID, public.clinic_role[], BOOLEAN)
  TO anon, authenticated, service_role;

-- ============================================================================
-- 4. 2-arg auth_has_clinic_role (EXACT signature preserved for 0001–0019 policies)
--    Delegates to scoped helper with p_allow_owner_exception = false (fail closed).
-- ============================================================================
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
  SELECT public.auth_has_clinic_role_scoped(target_clinic_id, allowed_roles, false);
$$;

REVOKE ALL ON FUNCTION public.auth_has_clinic_role(UUID, public.clinic_role[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.auth_has_clinic_role(UUID, public.clinic_role[])
  TO anon, authenticated, service_role;

-- ============================================================================
-- 5. Hardened auth_is_platform_admin with MFA & email checks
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
-- 6. Patient Portal RLS Hardening (H-11)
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
-- 7. Clinic sensitive columns: strengthen trigger to block owner modifications
--     to status and subscription_id via PostgREST (billing mutations are
--     server-side/service-role only).
-- ============================================================================
CREATE OR REPLACE FUNCTION public.guard_clinic_sensitive_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Allow service_role (auth.uid() IS NULL) or platform admin
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF NOT public.auth_is_platform_admin() THEN
    -- Block ALL non-platform-admin users (including clinic owner) from
    -- modifying ownership, subscription, deletion state, or clinic status.
    IF NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id
       OR NEW.subscription_id IS DISTINCT FROM OLD.subscription_id
       OR NEW.deleted_at IS DISTINCT FROM OLD.deleted_at
       OR NEW.status IS DISTINCT FROM OLD.status THEN
      RAISE EXCEPTION 'Clinic status, subscription, ownership, and deletion state are managed server-side only.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_clinic_sensitive_columns ON public.clinics;
CREATE TRIGGER trg_guard_clinic_sensitive_columns
  BEFORE UPDATE ON public.clinics
  FOR EACH ROW EXECUTE FUNCTION public.guard_clinic_sensitive_columns();

-- ============================================================================
-- 8. Explicitly allowed read/export/billing SELECT policies using scoped helper
--    with p_allow_owner_exception = true (owner retains access to locked/suspended
--    clinic for export and billing management).
-- ============================================================================

-- 8a. Clinic owner read (for export, dashboard) — allows locked/suspended access
DROP POLICY IF EXISTS clinics_owner_read ON public.clinics;
CREATE POLICY clinics_owner_read ON public.clinics
  FOR SELECT TO authenticated
  USING (
    public.auth_has_clinic_role_scoped(
      id,
      ARRAY['owner']::public.clinic_role[],
      true
    )
  );

-- 8b. Subscription owner read (for billing management) — allows locked/suspended access
DROP POLICY IF EXISTS subscriptions_owner_read ON public.subscriptions;
CREATE POLICY subscriptions_owner_read ON public.subscriptions
  FOR SELECT TO authenticated
  USING (
    owner_user_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.clinics c
      WHERE c.subscription_id = subscriptions.id
        AND public.auth_has_clinic_role_scoped(
          c.id,
          ARRAY['owner']::public.clinic_role[],
          true
        )
    )
  );

-- ============================================================================
-- 9. Storage: Ensure patient-documents policies use hardened helper
-- ============================================================================
-- Migration 0019 already updated storage policies to use auth_has_clinic_role.
-- Since we've hardened that function (2-arg now delegates to scoped with false),
-- storage policies automatically inherit the MFA, email, and entitlement checks.
-- No further action needed here.

-- ============================================================================
-- 10. Clinical Visits: Already blocked for receptionist/platform admin
-- ============================================================================
-- Migration 0003 already restricts clinical_visits to clinical roles only.
-- The hardened auth_has_clinic_role now also enforces MFA/email/entitlement
-- for those clinical roles automatically.

-- ============================================================================
-- Rollback (for reference — do not run unless reverting)
-- ============================================================================
-- DROP FUNCTION IF EXISTS public.auth_is_aal2();
-- DROP FUNCTION IF EXISTS public.auth_email_confirmed();
-- DROP FUNCTION IF EXISTS public.auth_has_clinic_role_scoped(UUID, public.clinic_role[], BOOLEAN);
-- -- Revert auth_has_clinic_role to 0017 version (2-arg, no MFA/email/entitlement checks,
-- -- s.id IS NULL allowed, profiles join present, owner exception unconditional):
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
--     LEFT JOIN public.subscriptions s ON s.id = c.subscription_id
--     LEFT JOIN public.profiles p ON p.id = cm.user_id
--     WHERE cm.clinic_id = target_clinic_id
--       AND cm.user_id = auth.uid()
--       AND cm.status = 'active'
--       AND c.deleted_at IS NULL
--       AND (c.status = 'active' OR c.owner_user_id = auth.uid())
--       AND (
--         s.id IS NULL
--         OR (
--           s.status IN ('active', 'trialing')
--           AND (
--             s.status = 'active'
--             OR (s.status = 'trialing' AND s.trial_ends_at > now())
--           )
--         )
--         OR c.owner_user_id = auth.uid()
--       )
--       AND cm.roles && allowed_roles
--   );
-- $$;
-- -- Revert auth_is_platform_admin to 0015 version (no MFA/email checks):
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
-- -- Restore guard_clinic_sensitive_columns to 0004 version (owner allowed):
-- CREATE OR REPLACE FUNCTION public.guard_clinic_sensitive_columns()
-- RETURNS TRIGGER
-- LANGUAGE plpgsql
-- SECURITY DEFINER
-- SET search_path = public
-- AS $$
-- BEGIN
--   IF auth.uid() IS NULL THEN RETURN NEW; END IF;
--   IF NOT public.auth_has_clinic_role(OLD.id, ARRAY['owner']::public.clinic_role[]) THEN
--     IF NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id
--        OR NEW.subscription_id IS DISTINCT FROM OLD.subscription_id
--        OR NEW.deleted_at IS DISTINCT FROM OLD.deleted_at THEN
--       RAISE EXCEPTION 'Only Clinic Owner may modify ownership, subscription, or deletion state.';
--     END IF;
--     IF NEW.status IS DISTINCT FROM OLD.status AND NOT public.auth_is_platform_admin() THEN
--       RAISE EXCEPTION 'Only Clinic Owner or Platform Admin may change clinic status.';
--     END IF;
--   END IF;
--   RETURN NEW;
-- END;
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
-- -- Restore clinics_owner_read to 0011 version:
-- DROP POLICY IF EXISTS clinics_owner_read ON public.clinics;
-- CREATE POLICY clinics_owner_read ON public.clinics
--   FOR SELECT TO authenticated
--   USING (owner_user_id = auth.uid() AND deleted_at IS NULL);
-- -- Remove subscriptions_owner_read policy:
-- DROP POLICY IF EXISTS subscriptions_owner_read ON public.subscriptions;
