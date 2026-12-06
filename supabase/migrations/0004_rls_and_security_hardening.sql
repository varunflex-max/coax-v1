-- ============================================================================
-- COAX V1 — Migration 0004: RLS & Privilege-Escalation Hardening (BUG-005)
-- ============================================================================

-- 1. Prevent managers from assigning or escalating 'owner' role in clinic_memberships
DROP POLICY IF EXISTS memberships_owner_manager_write ON public.clinic_memberships;

CREATE POLICY memberships_owner_all ON public.clinic_memberships
  FOR ALL USING (
    public.auth_has_clinic_role(clinic_id, ARRAY['owner']::public.clinic_role[])
  )
  WITH CHECK (
    public.auth_has_clinic_role(clinic_id, ARRAY['owner']::public.clinic_role[])
    OR (
      user_id = auth.uid()
      AND EXISTS (
        SELECT 1 FROM public.clinics c
        WHERE c.id = clinic_id
          AND c.owner_user_id = auth.uid()
          AND c.deleted_at IS NULL
      )
    )
  );

CREATE POLICY memberships_manager_non_owner_write ON public.clinic_memberships
  FOR ALL USING (
    public.auth_has_clinic_role(clinic_id, ARRAY['manager']::public.clinic_role[])
    AND NOT ('owner'::public.clinic_role = ANY(roles))
  )
  WITH CHECK (
    public.auth_has_clinic_role(clinic_id, ARRAY['manager']::public.clinic_role[])
    AND NOT ('owner'::public.clinic_role = ANY(roles))
  );

-- 2. Protect sensitive clinic columns (owner_user_id, subscription_id, deleted_at, status)
--    from non-owner, non-platform-admin, non-service-role updates
CREATE OR REPLACE FUNCTION public.guard_clinic_sensitive_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Allow service_role (auth.uid() IS NULL) or clinic owner or platform admin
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

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_clinic_sensitive_columns ON public.clinics;
CREATE TRIGGER trg_guard_clinic_sensitive_columns
  BEFORE UPDATE ON public.clinics
  FOR EACH ROW EXECUTE FUNCTION public.guard_clinic_sensitive_columns();

-- 3. Restrict dentist leave/schedule-change inserts to own membership and 'pending' status
DROP POLICY IF EXISTS leave_requests_dentist_insert ON public.schedule_change_requests;

CREATE POLICY leave_requests_dentist_insert ON public.schedule_change_requests
  FOR INSERT WITH CHECK (
    public.auth_has_clinic_role(clinic_id, ARRAY['owner','manager']::public.clinic_role[])
    OR (
      public.auth_has_clinic_role(clinic_id, ARRAY['dentist']::public.clinic_role[])
      AND status = 'pending'
      AND reviewed_by IS NULL
      AND reviewed_at IS NULL
      AND EXISTS (
        SELECT 1 FROM public.clinic_memberships cm
        WHERE cm.id = dentist_membership_id
          AND cm.clinic_id = clinic_id
          AND cm.user_id = auth.uid()
          AND cm.status = 'active'
      )
    )
  );

-- 4. Restrict patient portal self-updates to contact fields only (never clinic_id, allergies, etc.)
CREATE OR REPLACE FUNCTION public.guard_patient_portal_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF NOT public.auth_has_clinic_role(
    OLD.clinic_id,
    ARRAY['owner','manager','receptionist','dentist']::public.clinic_role[]
  ) THEN
    IF NEW.clinic_id IS DISTINCT FROM OLD.clinic_id
       OR NEW.portal_user_id IS DISTINCT FROM OLD.portal_user_id
       OR NEW.medical_conditions IS DISTINCT FROM OLD.medical_conditions
       OR NEW.allergies IS DISTINCT FROM OLD.allergies
       OR NEW.deleted_at IS DISTINCT FROM OLD.deleted_at THEN
      RAISE EXCEPTION 'Patient portal users cannot modify clinic binding or clinical/medical fields.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_patient_portal_update ON public.patients;
CREATE TRIGGER trg_guard_patient_portal_update
  BEFORE UPDATE ON public.patients
  FOR EACH ROW EXECUTE FUNCTION public.guard_patient_portal_update();
