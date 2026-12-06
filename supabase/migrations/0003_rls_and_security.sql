-- ============================================================================
-- COAX V1 — Migration 0003: Row Level Security (RLS) & Tenant Isolation
-- ============================================================================

-- Enable RLS on 100% of tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clinics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clinic_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_registration_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clinic_website_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.treatments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dentist_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.schedule_change_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clinical_visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clinic_activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;

-- Hardened helper functions (explicit search_path to prevent search_path hijacking)
CREATE OR REPLACE FUNCTION public.auth_has_clinic_role(
  target_clinic_id UUID,
  allowed_roles public.clinic_role[]
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.clinic_memberships cm
    JOIN public.clinics c ON c.id = cm.clinic_id
    WHERE cm.clinic_id = target_clinic_id
      AND cm.user_id = auth.uid()
      AND cm.status = 'active'
      AND c.deleted_at IS NULL
      AND cm.roles && allowed_roles
  );
$$;

CREATE OR REPLACE FUNCTION public.auth_is_platform_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.is_platform_admin = true
  );
$$;

-- Auto-provision public.profiles row when a user signs up in Supabase Auth
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', '')
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 1. Profiles: own profile only
CREATE POLICY profiles_select_own ON public.profiles
  FOR SELECT USING (id = auth.uid());
CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE USING (id = auth.uid()) WITH CHECK (id = auth.uid());

-- 2. Subscriptions: owner only (or Platform Admin read)
CREATE POLICY subscriptions_owner_all ON public.subscriptions
  FOR ALL USING (owner_user_id = auth.uid())
  WITH CHECK (owner_user_id = auth.uid());
CREATE POLICY subscriptions_platform_admin_read ON public.subscriptions
  FOR SELECT USING (public.auth_is_platform_admin());

-- 3. Clinics: public read if active; members read; owner/manager update; owner create/delete; platform admin read/suspend
CREATE POLICY clinics_public_read_active ON public.clinics
  FOR SELECT USING (status = 'active' AND deleted_at IS NULL);
CREATE POLICY clinics_member_read ON public.clinics
  FOR SELECT USING (
    public.auth_has_clinic_role(
      id,
      ARRAY['owner','manager','receptionist','dentist','assistant','nurse','hygienist']::public.clinic_role[]
    )
  );
CREATE POLICY clinics_owner_insert ON public.clinics
  FOR INSERT WITH CHECK (owner_user_id = auth.uid());
CREATE POLICY clinics_owner_manager_update ON public.clinics
  FOR UPDATE USING (
    public.auth_has_clinic_role(id, ARRAY['owner','manager']::public.clinic_role[])
    OR public.auth_is_platform_admin()
  );
CREATE POLICY clinics_platform_admin_read ON public.clinics
  FOR SELECT USING (public.auth_is_platform_admin());

-- 4. Clinic Memberships: members can read own clinic; owner/manager manage
CREATE POLICY memberships_read_own_or_clinic ON public.clinic_memberships
  FOR SELECT USING (
    user_id = auth.uid()
    OR public.auth_has_clinic_role(
      clinic_id,
      ARRAY['owner','manager','receptionist','dentist','assistant','nurse','hygienist']::public.clinic_role[]
    )
  );
CREATE POLICY memberships_owner_manager_write ON public.clinic_memberships
  FOR ALL USING (
    public.auth_has_clinic_role(clinic_id, ARRAY['owner','manager']::public.clinic_role[])
  )
  WITH CHECK (
    public.auth_has_clinic_role(clinic_id, ARRAY['owner','manager']::public.clinic_role[])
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

-- 5. Staff Registration Codes: owner/manager only (redemption uses service-role server action)
CREATE POLICY staff_codes_owner_manager ON public.staff_registration_codes
  FOR ALL USING (
    public.auth_has_clinic_role(clinic_id, ARRAY['owner','manager']::public.clinic_role[])
  )
  WITH CHECK (
    public.auth_has_clinic_role(clinic_id, ARRAY['owner','manager']::public.clinic_role[])
    AND bound_role <> 'owner'
  );

-- 6. Website Configs: public read when published & clinic active; owner/manager write
CREATE POLICY website_public_read ON public.clinic_website_configs
  FOR SELECT USING (
    is_published = true
    AND EXISTS (
      SELECT 1 FROM public.clinics c
      WHERE c.id = clinic_id AND c.status = 'active' AND c.deleted_at IS NULL
    )
  );
CREATE POLICY website_owner_manager_write ON public.clinic_website_configs
  FOR ALL USING (
    public.auth_has_clinic_role(clinic_id, ARRAY['owner','manager']::public.clinic_role[])
  )
  WITH CHECK (
    public.auth_has_clinic_role(clinic_id, ARRAY['owner','manager']::public.clinic_role[])
  );

-- 7. Treatments: public read active; clinic staff read; owner/manager write
CREATE POLICY treatments_public_read ON public.treatments
  FOR SELECT USING (
    is_active = true
    AND EXISTS (
      SELECT 1 FROM public.clinics c
      WHERE c.id = clinic_id AND c.status = 'active' AND c.deleted_at IS NULL
    )
  );
CREATE POLICY treatments_staff_read ON public.treatments
  FOR SELECT USING (
    public.auth_has_clinic_role(
      clinic_id,
      ARRAY['owner','manager','receptionist','dentist','assistant','nurse','hygienist']::public.clinic_role[]
    )
  );
CREATE POLICY treatments_owner_manager_write ON public.treatments
  FOR ALL USING (
    public.auth_has_clinic_role(clinic_id, ARRAY['owner','manager']::public.clinic_role[])
  )
  WITH CHECK (
    public.auth_has_clinic_role(clinic_id, ARRAY['owner','manager']::public.clinic_role[])
  );

-- 8. Dentist Schedules & 9. Schedule Change Requests
CREATE POLICY schedules_clinic_read ON public.dentist_schedules
  FOR SELECT USING (
    public.auth_has_clinic_role(
      clinic_id,
      ARRAY['owner','manager','receptionist','dentist','assistant','nurse','hygienist']::public.clinic_role[]
    )
  );
CREATE POLICY schedules_manage_write ON public.dentist_schedules
  FOR ALL USING (
    public.auth_has_clinic_role(clinic_id, ARRAY['owner','manager','receptionist']::public.clinic_role[])
  )
  WITH CHECK (
    public.auth_has_clinic_role(clinic_id, ARRAY['owner','manager','receptionist']::public.clinic_role[])
  );

CREATE POLICY leave_requests_read ON public.schedule_change_requests
  FOR SELECT USING (
    public.auth_has_clinic_role(
      clinic_id,
      ARRAY['owner','manager','receptionist','dentist']::public.clinic_role[]
    )
  );
CREATE POLICY leave_requests_dentist_insert ON public.schedule_change_requests
  FOR INSERT WITH CHECK (
    public.auth_has_clinic_role(clinic_id, ARRAY['owner','manager','dentist']::public.clinic_role[])
  );
CREATE POLICY leave_requests_approve_update ON public.schedule_change_requests
  FOR UPDATE USING (
    public.auth_has_clinic_role(clinic_id, ARRAY['owner','manager','receptionist']::public.clinic_role[])
  );

-- 10. Patients: strict clinic isolation + optional patient portal own read/update (Platform Admin blocked)
CREATE POLICY patients_staff_read ON public.patients
  FOR SELECT USING (
    public.auth_has_clinic_role(
      clinic_id,
      ARRAY['owner','manager','receptionist','dentist','assistant','nurse','hygienist']::public.clinic_role[]
    )
    OR portal_user_id = auth.uid()
  );
CREATE POLICY patients_staff_write ON public.patients
  FOR INSERT WITH CHECK (
    public.auth_has_clinic_role(
      clinic_id,
      ARRAY['owner','manager','receptionist','dentist']::public.clinic_role[]
    )
  );
CREATE POLICY patients_staff_or_portal_update ON public.patients
  FOR UPDATE USING (
    public.auth_has_clinic_role(
      clinic_id,
      ARRAY['owner','manager','receptionist','dentist']::public.clinic_role[]
    )
    OR portal_user_id = auth.uid()
  )
  WITH CHECK (
    public.auth_has_clinic_role(
      clinic_id,
      ARRAY['owner','manager','receptionist','dentist']::public.clinic_role[]
    )
    OR portal_user_id = auth.uid()
  );

-- 11. Appointments: strict clinic isolation + optional patient portal own read/cancel
CREATE POLICY appointments_staff_read ON public.appointments
  FOR SELECT USING (
    public.auth_has_clinic_role(
      clinic_id,
      ARRAY['owner','manager','receptionist','dentist','assistant','nurse','hygienist']::public.clinic_role[]
    )
    OR EXISTS (
      SELECT 1 FROM public.patients p
      WHERE p.id = patient_id AND p.portal_user_id = auth.uid()
    )
  );
CREATE POLICY appointments_staff_write ON public.appointments
  FOR ALL USING (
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

-- 12. Clinical Visits (SOAP): Receptionist & Platform Admin are HARD-BLOCKED
CREATE POLICY clinical_visits_clinical_read ON public.clinical_visits
  FOR SELECT USING (
    public.auth_has_clinic_role(
      clinic_id,
      ARRAY['owner','manager','dentist','assistant','nurse','hygienist']::public.clinic_role[]
    )
  );
CREATE POLICY clinical_visits_clinical_write ON public.clinical_visits
  FOR INSERT WITH CHECK (
    public.auth_has_clinic_role(
      clinic_id,
      ARRAY['owner','manager','dentist','assistant','nurse','hygienist']::public.clinic_role[]
    )
  );
CREATE POLICY clinical_visits_clinical_update ON public.clinical_visits
  FOR UPDATE USING (
    public.auth_has_clinic_role(
      clinic_id,
      ARRAY['owner','manager','dentist']::public.clinic_role[]
    )
  );

-- 13. Clinic Activity Logs: APPEND-ONLY (SELECT + INSERT only; NO UPDATE or DELETE policies)
CREATE POLICY activity_logs_staff_read ON public.clinic_activity_logs
  FOR SELECT USING (
    public.auth_has_clinic_role(
      clinic_id,
      ARRAY['owner','manager','receptionist','dentist','assistant','nurse','hygienist']::public.clinic_role[]
    )
  );
CREATE POLICY activity_logs_staff_insert ON public.clinic_activity_logs
  FOR INSERT WITH CHECK (
    public.auth_has_clinic_role(
      clinic_id,
      ARRAY['owner','manager','receptionist','dentist','assistant','nurse','hygienist']::public.clinic_role[]
    )
  );

-- 14. webhook_events & 15. rate_limits: server-only (service_role bypasses RLS; zero anon/authenticated policies)
