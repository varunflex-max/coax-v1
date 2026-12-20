-- ============================================================================
-- COAX V1 — Migration 0002: Normalized Multi-Tenant Tables, Constraints & Indexes
-- ============================================================================

-- 1. User Profiles (1:1 with Supabase auth.users)
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL,
  phone TEXT,
  is_platform_admin BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Owner Subscriptions (Approved V1 USD Plans + Razorpay)
CREATE TABLE public.subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  plan_type public.plan_type NOT NULL,
  clinic_limit SMALLINT NOT NULL CHECK (clinic_limit BETWEEN 1 AND 5),
  pending_clinic_limit SMALLINT CHECK (pending_clinic_limit BETWEEN 1 AND 5),
  currency CHAR(3) NOT NULL DEFAULT 'USD' CHECK (currency = 'USD'),
  status public.subscription_status NOT NULL DEFAULT 'trialing',
  razorpay_customer_id TEXT,
  razorpay_subscription_id TEXT UNIQUE,
  trial_ends_at TIMESTAMPTZ,
  current_period_start TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Clinics (Tenant Boundary)
CREATE TABLE public.clinics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id UUID NOT NULL REFERENCES public.subscriptions(id) ON DELETE RESTRICT,
  owner_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  name TEXT NOT NULL CHECK (char_length(trim(name)) >= 3),
  slug TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  timezone TEXT NOT NULL DEFAULT 'UTC',
  email TEXT,
  phone TEXT,
  address TEXT,
  status public.clinic_status NOT NULL DEFAULT 'active',
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Clinic Memberships & Roles (Multi-clinic Owners & Code-Joined Staff)
CREATE TABLE public.clinic_memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id UUID NOT NULL REFERENCES public.clinics(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  roles public.clinic_role[] NOT NULL CHECK (cardinality(roles) > 0),
  status public.membership_status NOT NULL DEFAULT 'active',
  display_title TEXT,
  bio TEXT,
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (clinic_id, user_id)
);

-- 5. Staff Registration Codes (Single-use, role-bound, 7-day expiring)
CREATE TABLE public.staff_registration_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id UUID NOT NULL REFERENCES public.clinics(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL UNIQUE,
  bound_role public.clinic_role NOT NULL CHECK (bound_role <> 'owner'),
  invited_email TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  used_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. Clinic Website Configuration
CREATE TABLE public.clinic_website_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id UUID NOT NULL UNIQUE REFERENCES public.clinics(id) ON DELETE CASCADE,
  hero_title TEXT NOT NULL,
  hero_subtitle TEXT,
  about_text TEXT,
  logo_url TEXT,
  hero_image_url TEXT,
  primary_color TEXT NOT NULL DEFAULT '#0F766E' CHECK (primary_color ~ '^#[0-9A-Fa-f]{6}$'),
  font_family TEXT NOT NULL DEFAULT 'Inter',
  opening_hours JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_published BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. Treatment & Service Catalogue
CREATE TABLE public.treatments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id UUID NOT NULL REFERENCES public.clinics(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  duration_minutes SMALLINT NOT NULL CHECK (duration_minutes > 0 AND duration_minutes <= 480),
  is_instant_bookable BOOLEAN NOT NULL DEFAULT false,
  display_price_usd NUMERIC(10, 2) CHECK (display_price_usd IS NULL OR display_price_usd >= 0),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 8. Dentist Schedules (Weekly Working Hours)
CREATE TABLE public.dentist_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id UUID NOT NULL REFERENCES public.clinics(id) ON DELETE CASCADE,
  dentist_membership_id UUID NOT NULL REFERENCES public.clinic_memberships(id) ON DELETE CASCADE,
  day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  start_time TIME NOT NULL,
  end_time TIME NOT NULL CHECK (end_time > start_time),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (clinic_id, dentist_membership_id, day_of_week)
);

-- 9. Dentist Leave & Schedule Change Requests
CREATE TABLE public.schedule_change_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id UUID NOT NULL REFERENCES public.clinics(id) ON DELETE CASCADE,
  dentist_membership_id UUID NOT NULL REFERENCES public.clinic_memberships(id) ON DELETE CASCADE,
  request_type public.leave_request_type NOT NULL,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL CHECK (ends_at > starts_at),
  reason TEXT,
  status public.leave_request_status NOT NULL DEFAULT 'pending',
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 10. Patients (Clinic-Isolated)
CREATE TABLE public.patients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id UUID NOT NULL REFERENCES public.clinics(id) ON DELETE RESTRICT,
  portal_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  email TEXT,
  phone TEXT NOT NULL,
  date_of_birth DATE,
  address TEXT,
  emergency_contact TEXT,
  medical_conditions TEXT,
  allergies TEXT,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 11. Appointments (With PostgreSQL Double-Booking Exclusion Constraint)
CREATE TABLE public.appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id UUID NOT NULL REFERENCES public.clinics(id) ON DELETE RESTRICT,
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
  treatment_id UUID NOT NULL REFERENCES public.treatments(id) ON DELETE RESTRICT,
  dentist_membership_id UUID REFERENCES public.clinic_memberships(id) ON DELETE RESTRICT,
  booking_type public.booking_type NOT NULL,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL CHECK (ends_at > starts_at),
  status public.appointment_status NOT NULL,
  patient_notes TEXT,
  cancellation_reason TEXT,
  reminder_sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT appointments_no_double_booking
    EXCLUDE USING gist (
      clinic_id WITH =,
      dentist_membership_id WITH =,
      tstzrange(starts_at, ends_at, '[)') WITH &&
    )
    WHERE (dentist_membership_id IS NOT NULL AND status IN ('confirmed', 'checked_in'))
);

-- 12. Clinical Visits (Structured SOAP Documentation)
CREATE TABLE public.clinical_visits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id UUID NOT NULL REFERENCES public.clinics(id) ON DELETE RESTRICT,
  appointment_id UUID REFERENCES public.appointments(id) ON DELETE RESTRICT,
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
  dentist_membership_id UUID NOT NULL REFERENCES public.clinic_memberships(id) ON DELETE RESTRICT,
  visit_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  treatments_performed JSONB NOT NULL DEFAULT '[]'::jsonb,
  medical_conditions_snapshot TEXT,
  allergies_snapshot TEXT,
  soap_subjective TEXT NOT NULL,
  soap_objective TEXT NOT NULL,
  soap_assessment TEXT NOT NULL,
  soap_plan TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 13. Clinic Activity / Audit Logs (Append-Only)
CREATE TABLE public.clinic_activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id UUID NOT NULL REFERENCES public.clinics(id) ON DELETE RESTRICT,
  actor_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  summary TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 14. Webhook Events (Razorpay Idempotency)
CREATE TABLE public.webhook_events (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 15. Lightweight Rate Limits (Approved PostgreSQL Rate-Limit Table)
CREATE TABLE public.rate_limits (
  key TEXT PRIMARY KEY,
  request_count INTEGER NOT NULL DEFAULT 1,
  window_reset_at TIMESTAMPTZ NOT NULL
);

-- ============================================================================
-- Indexes
-- ============================================================================
CREATE INDEX idx_subscriptions_owner ON public.subscriptions(owner_user_id, status);
CREATE INDEX idx_clinics_owner ON public.clinics(owner_user_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_memberships_user ON public.clinic_memberships(user_id, status);
CREATE INDEX idx_treatments_clinic_active ON public.treatments(clinic_id, is_active);
CREATE INDEX idx_patients_clinic_phone ON public.patients(clinic_id, phone) WHERE deleted_at IS NULL;
CREATE INDEX idx_patients_clinic_email ON public.patients(clinic_id, email) WHERE deleted_at IS NULL;
CREATE INDEX idx_patients_portal_user ON public.patients(portal_user_id) WHERE portal_user_id IS NOT NULL;
CREATE INDEX idx_webhook_events_updated ON public.webhook_events(updated_at);
CREATE INDEX idx_appointments_clinic_starts ON public.appointments(clinic_id, starts_at);
CREATE INDEX idx_appointments_dentist_starts ON public.appointments(clinic_id, dentist_membership_id, starts_at);
CREATE INDEX idx_appointments_reminder ON public.appointments(starts_at) WHERE status = 'confirmed' AND reminder_sent_at IS NULL;
CREATE INDEX idx_clinical_visits_patient ON public.clinical_visits(clinic_id, patient_id, visit_at DESC);
CREATE INDEX idx_clinical_visits_dentist ON public.clinical_visits(clinic_id, dentist_membership_id, visit_at DESC);
CREATE INDEX idx_activity_logs_clinic_created ON public.clinic_activity_logs(clinic_id, created_at DESC);

-- ============================================================================
-- Updated-At Triggers
-- ============================================================================
CREATE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_subscriptions_updated_at BEFORE UPDATE ON public.subscriptions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_clinics_updated_at BEFORE UPDATE ON public.clinics FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_memberships_updated_at BEFORE UPDATE ON public.clinic_memberships FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_website_configs_updated_at BEFORE UPDATE ON public.clinic_website_configs FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_treatments_updated_at BEFORE UPDATE ON public.treatments FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_dentist_schedules_updated_at BEFORE UPDATE ON public.dentist_schedules FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_schedule_requests_updated_at BEFORE UPDATE ON public.schedule_change_requests FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_patients_updated_at BEFORE UPDATE ON public.patients FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_appointments_updated_at BEFORE UPDATE ON public.appointments FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_clinical_visits_updated_at BEFORE UPDATE ON public.clinical_visits FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_webhook_events_updated_at BEFORE UPDATE ON public.webhook_events FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
