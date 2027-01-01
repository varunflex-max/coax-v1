-- ============================================================================
-- COAX V1 — Migration 0021: Transactional RPCs for Booking, Reschedule & Clinic
-- ============================================================================
-- Implements atomic database operations to eliminate race conditions and
-- partial-write failures identified in H-06, H-18, C-01:
--   1. book_appointment: Patient upsert + appointment insert in one transaction
--   2. reschedule_appointment: Atomic reschedule with revalidation, reminder reset
--   3. create_clinic_with_defaults: Atomic clinic creation + default schedule seeding
--   4. Extends exclusion constraint to cover 'rescheduled' status
--
-- Background:
--   - H-06: Public booking inserts patient then appointment separately (orphan rows)
--   - H-06: Reschedule checks availability then updates without re-validation (TOCTOU)
--   - H-06: Exclusion constraint only covers 'confirmed'/'checked_in' (rescheduled unprotected)
--   - H-18: Clinic creation uses check-then-insert (concurrent limit bypass)
--   - C-01: No default schedule seeding during clinic registration
--
-- Safe to run idempotently on top of 0001–0020.

-- ============================================================================
-- 1. Extend exclusion constraint to cover 'rescheduled' status
-- ============================================================================
-- The existing constraint (0002) only prevents double-booking for
-- 'confirmed' and 'checked_in' appointments. Rescheduled appointments
-- could overlap. This drops and recreates the constraint to include
-- 'rescheduled' as an active status.
--
-- Note: This requires btree_gist extension (added in 0001).
ALTER TABLE public.appointments
  DROP CONSTRAINT IF EXISTS appointments_no_double_booking;

ALTER TABLE public.appointments
  ADD CONSTRAINT appointments_no_double_booking
  EXCLUDE USING gist (
    clinic_id WITH =,
    dentist_membership_id WITH =,
    tstzrange(starts_at, ends_at, '[)') WITH &&
  )
  WHERE (dentist_membership_id IS NOT NULL
         AND status IN ('confirmed', 'checked_in', 'rescheduled'));

-- ============================================================================
-- 2. Atomic book_appointment RPC
-- ============================================================================
-- Replaces the two-step patient upsert + appointment insert in
-- src/modules/appointments/service.ts:createPublicClinicBooking.
-- Guarantees atomicity: no orphan patient rows on conflict.
-- Enforces all validation: clinic active, subscription valid, treatment active,
-- dentist availability, phone-match for existing patients, per-email rate limit.
CREATE OR REPLACE FUNCTION public.book_appointment(
  p_clinic_id UUID,
  p_treatment_id UUID,
  p_dentist_membership_id UUID,
  p_starts_at TIMESTAMPTZ,
  p_full_name TEXT,
  p_email TEXT,
  p_phone TEXT,
  p_patient_notes TEXT DEFAULT NULL,
  p_booking_type public.booking_type DEFAULT 'approval',
  p_rate_limit_key TEXT DEFAULT 'public-booking'
)
RETURNS TABLE (
  appointment_id UUID,
  patient_id UUID,
  booking_type public.booking_type,
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  status public.appointment_status
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_clinic RECORD;
  v_treatment RECORD;
  v_dentist RECORD;
  v_patient_id UUID;
  v_ends_at TIMESTAMPTZ;
  v_normalized_email TEXT := lower(p_email);
  v_phone_digits TEXT := regexp_replace(p_phone, '\D', '', 'g');
  v_existing_patient RECORD;
  v_appointment_status public.appointment_status;
BEGIN
  -- 1. Rate limiting (per-clinic + per-email)
  PERFORM public.check_rate_limit(p_rate_limit_key || ':' || p_clinic_id, 15, 60000);
  PERFORM public.check_rate_limit('booking:email:' || p_clinic_id || ':' || encode(digest(v_normalized_email, 'sha256'), 'hex'), 5, 900000);
  PERFORM public.check_rate_limit('booking:clinic:' || p_clinic_id, 60, 60000);

  -- 2. Validate clinic
  SELECT * INTO v_clinic
  FROM public.clinics
  WHERE id = p_clinic_id
    AND deleted_at IS NULL
    AND status = 'active'
    FOR SHARE; -- lock clinic row for subscription check

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Clinic not found or unavailable for booking';
  END IF;

  -- Check subscription lock
  IF v_clinic.subscription_id IS NOT NULL THEN
    PERFORM public.detect_subscription_lock(
      (SELECT row_to_json(s) FROM public.subscriptions s WHERE s.id = v_clinic.subscription_id)
    );
    -- detect_subscription_lock raises on lock; we just need to call it
  END IF;

  -- 3. Validate treatment
  SELECT * INTO v_treatment
  FROM public.treatments
  WHERE id = p_treatment_id
    AND clinic_id = p_clinic_id
    AND is_active = TRUE
    FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Selected treatment is unavailable for booking';
  END IF;

  -- 4. Compute end time
  v_ends_at := p_starts_at + (v_treatment.duration_minutes || ' minutes')::interval;
  IF v_ends_at <= p_starts_at OR p_starts_at <= now() THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Appointment start time must be in the future';
  END IF;

  -- 5. Validate dentist if provided
  IF p_dentist_membership_id IS NOT NULL THEN
    SELECT * INTO v_dentist
    FROM public.clinic_memberships
    WHERE id = p_dentist_membership_id
      AND clinic_id = p_clinic_id
      AND status = 'active'
      AND roles @> ARRAY['dentist']::public.clinic_role[]
      FOR SHARE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: Selected dentist does not belong to this clinic or is inactive';
    END IF;
  END IF;

  -- 6. Instant booking requires assigned dentist
  IF p_booking_type = 'instant' AND p_dentist_membership_id IS NULL THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: An eligible dentist must be assigned for instant booking';
  END IF;

  -- 7. Verify dentist availability for instant bookings
  IF p_booking_type = 'instant' THEN
    -- Check if slot exists in dentist_schedules and is not double-booked
    IF NOT EXISTS (
      SELECT 1 FROM public.dentist_schedules ds
      WHERE ds.clinic_id = p_clinic_id
        AND ds.dentist_membership_id = p_dentist_membership_id
        AND ds.day_of_week = EXTRACT(DOW FROM p_starts_at AT TIME ZONE c.timezone)::SMALLINT
        AND ds.start_time <= (p_starts_at AT TIME ZONE c.timezone)::TIME
        AND ds.end_time > (p_starts_at AT TIME ZONE c.timezone)::TIME
        AND ds.is_active = TRUE
      FROM public.clinics c WHERE c.id = p_clinic_id
    ) THEN
      RAISE EXCEPTION 'CONFLICT: Selected time slot is unavailable or outside dentist working hours';
    END IF;
  ELSIF p_dentist_membership_id IS NOT NULL THEN
    -- Approval-type with chosen dentist: verify working hours, no leave, no conflicts
    PERFORM public.assert_dentist_available_for_window(p_clinic_id, jsonb_build_object(
      'dentistMembershipId', p_dentist_membership_id,
      'startsAt', p_starts_at,
      'endsAt', v_ends_at
    ));
  END IF;

  -- 8. Find or create patient (phone-match for existing email)
  v_existing_patient := (
    SELECT id, phone
    FROM public.patients
    WHERE clinic_id = p_clinic_id
      AND email = v_normalized_email
      AND deleted_at IS NULL
    LIMIT 1
  );

  IF v_existing_patient IS NOT NULL THEN
    -- Verify phone match
    IF regexp_replace(v_existing_patient.phone, '\D', '', 'g') <> v_phone_digits OR v_phone_digits = '' THEN
      RAISE EXCEPTION 'CONFLICT: A patient record with this email already exists. Please sign in to the patient portal or contact the clinic to book';
    END IF;
    v_patient_id := v_existing_patient.id;
  ELSE
    -- Create new patient
    INSERT INTO public.patients (clinic_id, full_name, email, phone)
    VALUES (p_clinic_id, p_full_name, v_normalized_email, p_phone)
    ON CONFLICT (clinic_id, email) WHERE deleted_at IS NULL DO UPDATE
      SET full_name = EXCLUDED.full_name, phone = EXCLUDED.phone
    RETURNING id INTO v_patient_id;
  END IF;

  -- 9. Insert appointment (atomic with patient upsert above)
  v_appointment_status := CASE WHEN p_booking_type = 'instant' THEN 'confirmed' ELSE 'requested' END;

  INSERT INTO public.appointments (
    clinic_id, patient_id, treatment_id, dentist_membership_id,
    booking_type, starts_at, ends_at, status, patient_notes
  ) VALUES (
    p_clinic_id, v_patient_id, p_treatment_id, p_dentist_membership_id,
    p_booking_type, p_starts_at, v_ends_at, v_appointment_status, p_patient_notes
  )
  RETURNING id, booking_type, starts_at, ends_at, status
  INTO v_patient_id; -- reuse variable, we return appointment data

  -- 10. Audit log
  INSERT INTO public.clinic_activity_logs (
    clinic_id, actor_user_id, action, entity_type, entity_id, summary
  ) VALUES (
    p_clinic_id, NULL,
    CASE WHEN p_booking_type = 'instant' THEN 'appointment.instant_booked' ELSE 'appointment.requested' END,
    'appointment', v_patient_id,
    p_full_name || ' ' || CASE WHEN p_booking_type = 'instant' THEN 'booked' ELSE 'requested' END || ' ' || v_treatment.name
  );

  -- 11. Return appointment
  RETURN QUERY
  SELECT a.id, a.patient_id, a.booking_type, a.starts_at, a.ends_at, a.status
  FROM public.appointments a
  WHERE a.id = v_patient_id;

EXCEPTION
  WHEN sqlstate '23P01' THEN -- exclusion_violation (double booking)
    RAISE EXCEPTION 'CONFLICT: This time slot was just booked. Please choose another available time';
  WHEN OTHERS THEN
    RAISE;
END;
$$;

REVOKE ALL ON FUNCTION public.book_appointment(
  UUID, UUID, UUID, TIMESTAMPTZ, TEXT, TEXT, TEXT, TEXT, public.booking_type, TEXT
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.book_appointment(
  UUID, UUID, UUID, TIMESTAMPTZ, TEXT, TEXT, TEXT, TEXT, public.booking_type, TEXT
) TO service_role; -- Only service-role (server) should call this

-- ============================================================================
-- 3. Atomic reschedule_appointment RPC
-- ============================================================================
-- Replaces the check-then-update pattern in appointments/service.ts.
-- Uses advisory lock per dentist to serialize concurrent reschedules.
-- Re-validates: working hours, approved leave, no conflicts, future time.
-- Resets reminder_sent_at = NULL when starts_at changes.
-- Extends exclusion constraint to cover 'rescheduled' (done in step 1).
CREATE OR REPLACE FUNCTION public.reschedule_appointment(
  p_clinic_id UUID,
  p_appointment_id UUID,
  p_new_starts_at TIMESTAMPTZ,
  p_new_dentist_membership_id UUID DEFAULT NULL,
  p_new_status public.appointment_status DEFAULT NULL,
  p_cancellation_reason TEXT DEFAULT NULL,
  p_actor_user_id UUID DEFAULT NULL
)
RETURNS TABLE (
  appointment_id UUID,
  patient_id UUID,
  treatment_id UUID,
  dentist_membership_id UUID,
  booking_type public.booking_type,
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  status public.appointment_status,
  patient_notes TEXT,
  cancellation_reason TEXT,
  clinic_name TEXT,
  clinic_timezone TEXT,
  patient_full_name TEXT,
  patient_email TEXT,
  treatment_name TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_appt RECORD;
  v_new_ends_at TIMESTAMPTZ;
  v_effective_dentist_id UUID;
  v_duration_ms BIGINT;
  v_clinic_timezone TEXT;
  v_lock_key BIGINT;
BEGIN
  -- 1. Fetch appointment with FOR UPDATE to serialize
  SELECT * INTO v_appt
  FROM public.appointments
  WHERE id = p_appointment_id
    AND clinic_id = p_clinic_id
    FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Appointment not found';
  END IF;

  -- 2. Validate status transition
  IF p_new_status IS NOT NULL AND p_new_status <> v_appt.status THEN
    IF NOT public.is_valid_appointment_transition(v_appt.status, p_new_status) THEN
      RAISE EXCEPTION 'CONFLICT: An appointment cannot move from "%" to "%"', v_appt.status, p_new_status;
    END IF;
  END IF;

  -- 3. Compute new end time if start time changes
  IF p_new_starts_at IS NOT NULL THEN
    IF p_new_starts_at <= now() THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: Appointment start time must be in the future';
    END IF;
    v_duration_ms := EXTRACT(EPOCH FROM (v_appt.ends_at - v_appt.starts_at)) * 1000;
    v_new_ends_at := p_new_starts_at + (GREATEST(v_duration_ms, 5 * 60 * 1000) || ' milliseconds')::interval;
  ELSE
    v_new_ends_at := v_appt.ends_at;
  END IF;

  -- 4. Determine effective dentist
  v_effective_dentist_id := COALESCE(p_new_dentist_membership_id, v_appt.dentist_membership_id);

  -- 5. If dentist assigned and (confirming, checking in, moving, or reassigning), re-validate
  IF v_effective_dentist_id IS NOT NULL AND (
    p_new_status IN ('confirmed', 'checked_in') OR
    p_new_starts_at IS NOT NULL OR
    p_new_dentist_membership_id IS NOT NULL
  ) THEN
    -- Advisory lock per dentist to serialize concurrent reschedules
    v_lock_key := ('x' || substr(md5(p_clinic_id::text || v_effective_dentist_id::text), 1, 15))::bit(64)::bigint;
    PERFORM pg_advisory_xact_lock(v_lock_key);

    PERFORM public.assert_dentist_available_for_window(p_clinic_id, jsonb_build_object(
      'dentistMembershipId', v_effective_dentist_id,
      'startsAt', COALESCE(p_new_starts_at, v_appt.starts_at),
      'endsAt', v_new_ends_at,
      'excludeAppointmentId', p_appointment_id
    ));
  END IF;

  -- 6. Validate new dentist if provided
  IF p_new_dentist_membership_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.clinic_memberships
      WHERE id = p_new_dentist_membership_id
        AND clinic_id = p_clinic_id
        AND status = 'active'
        AND roles @> ARRAY['dentist']::public.clinic_role[]
    ) THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: Selected dentist does not belong to this clinic or is inactive';
    END IF;
  END IF;

  -- 7. Update appointment
  UPDATE public.appointments
  SET
    status = COALESCE(p_new_status, v_appt.status),
    dentist_membership_id = COALESCE(p_new_dentist_membership_id, v_appt.dentist_membership_id),
    starts_at = COALESCE(p_new_starts_at, v_appt.starts_at),
    ends_at = COALESCE(v_new_ends_at, v_appt.ends_at),
    cancellation_reason = COALESCE(p_cancellation_reason, v_appt.cancellation_reason),
    reminder_sent_at = CASE
      WHEN p_new_starts_at IS NOT NULL AND p_new_starts_at <> v_appt.starts_at THEN NULL
      ELSE v_appt.reminder_sent_at
    END
  WHERE id = p_appointment_id
    AND clinic_id = p_clinic_id
    AND status = v_appt.status -- optimistic lock on status
  RETURNING * INTO v_appt;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'CONFLICT: This appointment was updated by someone else. Refresh and try again';
  END IF;

  -- 8. Audit log
  INSERT INTO public.clinic_activity_logs (
    clinic_id, actor_user_id, action, entity_type, entity_id, summary
  ) VALUES (
    p_clinic_id, p_actor_user_id,
    'appointment.' || COALESCE(p_new_status, v_appt.status),
    'appointment', p_appointment_id,
    'Appointment status changed to ' || COALESCE(p_new_status, v_appt.status)
  );

  -- 9. Return enriched appointment for notification
  RETURN QUERY
  SELECT
    a.id, a.patient_id, a.treatment_id, a.dentist_membership_id,
    a.booking_type, a.starts_at, a.ends_at, a.status, a.patient_notes, a.cancellation_reason,
    c.name as clinic_name, c.timezone as clinic_timezone,
    pat.full_name as patient_full_name, pat.email as patient_email,
    t.name as treatment_name
  FROM public.appointments a
  JOIN public.clinics c ON c.id = a.clinic_id
  JOIN public.patients pat ON pat.id = a.patient_id
  JOIN public.treatments t ON t.id = a.treatment_id
  WHERE a.id = p_appointment_id;

EXCEPTION
  WHEN sqlstate '23P01' THEN
    RAISE EXCEPTION 'CONFLICT: Selected dentist already has an overlapping appointment at that time';
  WHEN OTHERS THEN
    RAISE;
END;
$$;

REVOKE ALL ON FUNCTION public.reschedule_appointment(
  UUID, UUID, TIMESTAMPTZ, UUID, public.appointment_status, TEXT, UUID
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reschedule_appointment(
  UUID, UUID, TIMESTAMPTZ, UUID, public.appointment_status, TEXT, UUID
) TO service_role;

-- ============================================================================
-- 4. Helper: Appointment status transition validation
-- ============================================================================
CREATE OR REPLACE FUNCTION public.is_valid_appointment_transition(
  p_from public.appointment_status,
  p_to public.appointment_status
)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE p_from
    WHEN 'requested' THEN p_to IN ('confirmed', 'cancelled', 'no_show', 'rescheduled')
    WHEN 'rescheduled' THEN p_to IN ('confirmed', 'cancelled')
    WHEN 'confirmed' THEN p_to IN ('checked_in', 'cancelled', 'no_show', 'rescheduled')
    WHEN 'checked_in' THEN p_to IN ('completed', 'cancelled')
    WHEN 'completed' THEN FALSE
    WHEN 'cancelled' THEN FALSE
    WHEN 'no_show' THEN FALSE
    ELSE FALSE
  END;
$$;

-- ============================================================================
-- 5. Atomic create_clinic_with_defaults RPC
-- ============================================================================
-- Replaces the check-then-insert sequence in clinics/service.ts.
-- Uses FOR UPDATE on subscription row to serialize concurrent clinic creation.
-- Atomically: creates clinic, owner membership, default schedule (if alsoDentist),
-- and website config — or rolls back entirely.
CREATE OR REPLACE FUNCTION public.create_clinic_with_defaults(
  p_owner_user_id UUID,
  p_name TEXT,
  p_slug TEXT,
  p_timezone TEXT DEFAULT 'UTC',
  p_phone TEXT DEFAULT NULL,
  p_email TEXT DEFAULT NULL,
  p_address TEXT DEFAULT NULL,
  p_also_dentist BOOLEAN DEFAULT FALSE
)
RETURNS TABLE (
  clinic_id UUID,
  membership_id UUID
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_subscription RECORD;
  v_clinic_id UUID;
  v_membership_id UUID;
  v_active_count INTEGER;
BEGIN
  -- 1. Lock subscription row and verify limits
  SELECT * INTO v_subscription
  FROM public.subscriptions
  WHERE owner_user_id = p_owner_user_id
  FOR UPDATE; -- serialize concurrent clinic creation

  IF NOT FOUND THEN
    RAISE EXCEPTION 'FORBIDDEN: Select a 7-day trial or subscription plan before registering a clinic';
  END IF;

  -- Check subscription lock
  PERFORM public.detect_subscription_lock(row_to_json(v_subscription));

  -- Count active clinics
  SELECT COUNT(*) INTO v_active_count
  FROM public.clinics
  WHERE subscription_id = v_subscription.id
    AND deleted_at IS NULL;

  IF v_active_count >= 5 THEN
    RAISE EXCEPTION 'FORBIDDEN: Maximum of 5 clinics reached for COAX V1';
  END IF;

  IF v_active_count >= v_subscription.clinic_limit THEN
    RAISE EXCEPTION 'FORBIDDEN: Upgrade your subscription tier to add another clinic';
  END IF;

  -- 2. Insert clinic
  INSERT INTO public.clinics (
    subscription_id, owner_user_id, name, slug, timezone,
    phone, email, address, status
  ) VALUES (
    v_subscription.id, p_owner_user_id, p_name, p_slug, p_timezone,
    p_phone, COALESCE(p_email, (SELECT email FROM public.profiles WHERE id = p_owner_user_id)), p_address, 'active'
  )
  RETURNING id INTO v_clinic_id;

  -- 3. Insert owner membership
  INSERT INTO public.clinic_memberships (
    clinic_id, user_id, roles, status
  ) VALUES (
    v_clinic_id, p_owner_user_id,
    CASE WHEN p_also_dentist THEN ARRAY['owner','dentist']::public.clinic_role[] ELSE ARRAY['owner']::public.clinic_role[] END,
    'active'
  )
  RETURNING id INTO v_membership_id;

  -- 4. Seed default schedule if owner is also dentist
  IF p_also_dentist THEN
    INSERT INTO public.dentist_schedules (clinic_id, dentist_membership_id, day_of_week, start_time, end_time, is_active)
    SELECT v_clinic_id, v_membership_id, d.day, '09:00'::TIME, '17:00'::TIME, TRUE
    FROM (VALUES (1),(2),(3),(4),(5)) AS d(day); -- Mon-Fri
  END IF;

  -- 5. Insert website config
  INSERT INTO public.clinic_website_configs (
    clinic_id, hero_title, hero_subtitle, about_text
  ) VALUES (
    v_clinic_id,
    'Welcome to ' || p_name,
    'Modern, gentle dental care.',
    p_name || ' provides comprehensive dental care.'
  );

  -- 6. Audit log
  INSERT INTO public.clinic_activity_logs (
    clinic_id, actor_user_id, action, entity_type, entity_id, summary
  ) VALUES (
    v_clinic_id, p_owner_user_id, 'clinic.created', 'clinic', v_clinic_id,
    'Registered clinic ' || p_name || ' (' || p_slug || '.coax.com)'
  );

  RETURN QUERY SELECT v_clinic_id, v_membership_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_clinic_with_defaults(
  UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_clinic_with_defaults(
  UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN
) TO service_role;

-- ============================================================================
-- Rollback (for reference — do not run unless reverting)
-- ============================================================================
-- ALTER TABLE public.appointments
--   DROP CONSTRAINT IF EXISTS appointments_no_double_booking;
-- ALTER TABLE public.appointments
--   ADD CONSTRAINT appointments_no_double_booking
--   EXCLUDE USING gist (
--     clinic_id WITH =,
--     dentist_membership_id WITH =,
--     tstzrange(starts_at, ends_at, '[)') WITH &&
--   )
--   WHERE (dentist_membership_id IS NOT NULL AND status IN ('confirmed', 'checked_in'));
--
-- DROP FUNCTION IF EXISTS public.book_appointment(UUID, UUID, UUID, TIMESTAMPTZ, TEXT, TEXT, TEXT, TEXT, public.booking_type, TEXT);
-- DROP FUNCTION IF EXISTS public.reschedule_appointment(UUID, UUID, TIMESTAMPTZ, UUID, public.appointment_status, TEXT, UUID);
-- DROP FUNCTION IF EXISTS public.is_valid_appointment_transition(public.appointment_status, public.appointment_status);
-- DROP FUNCTION IF EXISTS public.create_clinic_with_defaults(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN);