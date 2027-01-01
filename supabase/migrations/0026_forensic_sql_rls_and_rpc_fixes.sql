-- ============================================================================
-- COAX V1 — Migration 0026: Forensic SQL, RLS, Trigger & RPC Fixes
-- ============================================================================
-- Forward-only remediation for verified defects in migrations 0008, 0020,
-- 0021, 0022, 0023, and 0024. Safe to run idempotently on top of 0001–0025.
--
-- Fixes:
--   DB-01: Defines missing helper RPCs public.detect_subscription_lock() and
--          public.assert_dentist_available_for_window() called by 0021.
--   DB-02: Fixes syntax and runtime defects in public.book_appointment()
--          (duplicate FROM clause, multi-column scalar subquery, mismatched
--          ON CONFLICT index, 5-column INTO 1-variable, ignored rate-limit
--          return values, case-sensitive email lookup).
--   DB-03: Fixes public.claim_webhook_event() so retried 'failed' events
--          return TRUE (not FALSE via xmax=0) and already-pending/processed/
--          ignored events return FALSE (never NULL).
--   DB-04: Enables RLS on public.audit_outbox, revokes client access, and
--          removes unused variable / hardens metadata default in
--          public.retry_audit_outbox().
--   DB-05: Fixes subscriptions_owner_read policy (0020) which used a broken
--          scalar subquery (wrong column clinic_id + multi-row error for
--          multi-clinic owners).
--   DB-06: Restores verification-column guardrails (0010) and hardened
--          search_path inside guard_clinic_sensitive_columns() (0020).
--   DB-07: Hardens clinic-assets storage INSERT/UPDATE/DELETE policies with
--          guarded UUID casts and auth_has_clinic_role() (matching 0019).
--   DB-08: Tightens search_path and REVOKE ALL on trigger-only functions
--          prevent_audit_log_mutation() and prevent_audit_outbox_mutation().
--   DB-09: Drops NOT NULL / DEFAULT on webhook_events.processed_at so pending
--          and failed rows do not carry a misleading processed timestamp.

-- ----------------------------------------------------------------------------
-- DB-01: Missing helpers required by 0021 transactional RPCs
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.detect_subscription_lock(
  p_subscription jsonb
)
RETURNS VOID
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_status TEXT;
  v_trial_ends_at TIMESTAMPTZ;
  v_period_end TIMESTAMPTZ;
BEGIN
  IF p_subscription IS NULL THEN
    RAISE EXCEPTION 'LOCKED: No active subscription found for this clinic.';
  END IF;

  v_status := p_subscription ->> 'status';
  v_trial_ends_at := NULLIF(p_subscription ->> 'trial_ends_at', '')::TIMESTAMPTZ;
  v_period_end := NULLIF(p_subscription ->> 'current_period_end', '')::TIMESTAMPTZ;

  IF v_status IN ('locked', 'cancelled', 'past_due') THEN
    RAISE EXCEPTION 'LOCKED: Clinic subscription is % and must be renewed to continue.', v_status;
  END IF;

  IF v_status = 'trialing' AND (v_trial_ends_at IS NULL OR v_trial_ends_at <= now()) THEN
    RAISE EXCEPTION 'LOCKED: Clinic trial has expired. Please subscribe to continue.';
  END IF;

  IF v_status = 'active' AND v_period_end IS NOT NULL AND v_period_end <= now() THEN
    RAISE EXCEPTION 'LOCKED: Clinic subscription period has expired. Please renew to continue.';
  END IF;
END;
$$;

-- Overload accepting json for callers using row_to_json(...) (0021).
CREATE OR REPLACE FUNCTION public.detect_subscription_lock(
  p_subscription json
)
RETURNS VOID
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM public.detect_subscription_lock(p_subscription::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.detect_subscription_lock(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.detect_subscription_lock(jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.detect_subscription_lock(json) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.detect_subscription_lock(json) TO service_role;

CREATE OR REPLACE FUNCTION public.assert_dentist_available_for_window(
  p_clinic_id UUID,
  p_payload jsonb
)
RETURNS VOID
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_dentist_id UUID := NULLIF(p_payload ->> 'dentistMembershipId', '')::UUID;
  v_starts_at TIMESTAMPTZ := NULLIF(p_payload ->> 'startsAt', '')::TIMESTAMPTZ;
  v_ends_at TIMESTAMPTZ := NULLIF(p_payload ->> 'endsAt', '')::TIMESTAMPTZ;
  v_exclude_id UUID := NULLIF(p_payload ->> 'excludeAppointmentId', '')::UUID;
  v_timezone TEXT;
  v_local_start TIMESTAMP;
  v_local_end TIMESTAMP;
BEGIN
  IF v_dentist_id IS NULL OR v_starts_at IS NULL OR v_ends_at IS NULL THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Dentist and appointment window are required.';
  END IF;

  IF v_ends_at <= v_starts_at THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Appointment end time must be after start time.';
  END IF;

  SELECT c.timezone INTO v_timezone
  FROM public.clinics c
  WHERE c.id = p_clinic_id
    AND c.deleted_at IS NULL;

  IF v_timezone IS NULL THEN
    RAISE EXCEPTION 'NOT_FOUND: Clinic not found.';
  END IF;

  v_local_start := v_starts_at AT TIME ZONE v_timezone;
  v_local_end := v_ends_at AT TIME ZONE v_timezone;

  -- Must fit within an active schedule row on the clinic's local day.
  IF v_local_start::date <> v_local_end::date OR NOT EXISTS (
    SELECT 1
    FROM public.dentist_schedules ds
    WHERE ds.clinic_id = p_clinic_id
      AND ds.dentist_membership_id = v_dentist_id
      AND ds.day_of_week = EXTRACT(DOW FROM v_local_start)::SMALLINT
      AND ds.is_active = TRUE
      AND ds.start_time <= v_local_start::TIME
      AND ds.end_time >= v_local_end::TIME
  ) THEN
    RAISE EXCEPTION 'CONFLICT: Selected time slot is outside the dentist working hours.';
  END IF;

  -- Must not overlap approved leave / schedule change blocks.
  IF EXISTS (
    SELECT 1
    FROM public.schedule_change_requests scr
    WHERE scr.clinic_id = p_clinic_id
      AND scr.dentist_membership_id = v_dentist_id
      AND scr.status = 'approved'
      AND tstzrange(scr.starts_at, scr.ends_at, '[)') && tstzrange(v_starts_at, v_ends_at, '[)')
  ) THEN
    RAISE EXCEPTION 'CONFLICT: Selected dentist is unavailable due to approved leave.';
  END IF;

  -- Must not overlap active appointments (excluding the appointment being rescheduled).
  IF EXISTS (
    SELECT 1
    FROM public.appointments a
    WHERE a.clinic_id = p_clinic_id
      AND a.dentist_membership_id = v_dentist_id
      AND a.status IN ('confirmed', 'checked_in', 'rescheduled')
      AND (v_exclude_id IS NULL OR a.id <> v_exclude_id)
      AND tstzrange(a.starts_at, a.ends_at, '[)') && tstzrange(v_starts_at, v_ends_at, '[)')
  ) THEN
    RAISE EXCEPTION 'CONFLICT: Selected dentist already has an overlapping appointment at that time.';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.assert_dentist_available_for_window(UUID, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.assert_dentist_available_for_window(UUID, jsonb) TO service_role;

-- ----------------------------------------------------------------------------
-- DB-02: Fix syntax & runtime defects in public.book_appointment() (0021)
-- ----------------------------------------------------------------------------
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
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_clinic RECORD;
  v_treatment RECORD;
  v_dentist RECORD;
  v_patient_id UUID;
  v_appointment_id UUID;
  v_ends_at TIMESTAMPTZ;
  v_normalized_email TEXT := lower(btrim(p_email));
  v_phone_digits TEXT := regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g');
  v_existing_patient RECORD;
  v_appointment_status public.appointment_status;
  v_allowed BOOLEAN;
BEGIN
  -- 1. Enforce rate limits (per-caller/clinic, per-email, global per-clinic)
  SELECT rl.allowed INTO v_allowed
  FROM public.check_rate_limit(p_rate_limit_key || ':' || p_clinic_id, 15, 60000) AS rl;
  IF NOT COALESCE(v_allowed, FALSE) THEN
    RAISE EXCEPTION 'CONFLICT: Too many booking requests. Please wait a moment and try again.';
  END IF;

  SELECT rl.allowed INTO v_allowed
  FROM public.check_rate_limit(
    'booking:email:' || p_clinic_id || ':' || encode(digest(v_normalized_email, 'sha256'), 'hex'),
    5,
    900000
  ) AS rl;
  IF NOT COALESCE(v_allowed, FALSE) THEN
    RAISE EXCEPTION 'CONFLICT: Too many booking requests for this email. Please wait and try again.';
  END IF;

  SELECT rl.allowed INTO v_allowed
  FROM public.check_rate_limit('booking:clinic:' || p_clinic_id, 60, 60000) AS rl;
  IF NOT COALESCE(v_allowed, FALSE) THEN
    RAISE EXCEPTION 'CONFLICT: Clinic booking queue is busy. Please try again shortly.';
  END IF;

  -- 2. Validate clinic
  SELECT * INTO v_clinic
  FROM public.clinics
  WHERE id = p_clinic_id
    AND deleted_at IS NULL
    AND status = 'active'
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Clinic not found or unavailable for booking';
  END IF;

  IF v_clinic.subscription_id IS NOT NULL THEN
    PERFORM public.detect_subscription_lock(
      (SELECT row_to_json(s) FROM public.subscriptions s WHERE s.id = v_clinic.subscription_id)
    );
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

  -- 7. Verify dentist availability (working hours, approved leave, overlaps)
  IF p_dentist_membership_id IS NOT NULL THEN
    PERFORM public.assert_dentist_available_for_window(
      p_clinic_id,
      jsonb_build_object(
        'dentistMembershipId', p_dentist_membership_id,
        'startsAt', p_starts_at,
        'endsAt', v_ends_at
      )
    );
  END IF;

  -- 8. Find or create patient (case-insensitive email + phone verification)
  SELECT p.id, p.phone
  INTO v_existing_patient
  FROM public.patients p
  WHERE p.clinic_id = p_clinic_id
    AND lower(p.email) = v_normalized_email
    AND p.deleted_at IS NULL
  LIMIT 1;

  IF FOUND THEN
    IF regexp_replace(COALESCE(v_existing_patient.phone, ''), '\D', '', 'g') <> v_phone_digits
       OR v_phone_digits = '' THEN
      RAISE EXCEPTION 'CONFLICT: A patient record with this email already exists. Please sign in to the patient portal or contact the clinic to book';
    END IF;
    v_patient_id := v_existing_patient.id;
  ELSE
    INSERT INTO public.patients (clinic_id, full_name, email, phone)
    VALUES (p_clinic_id, p_full_name, v_normalized_email, p_phone)
    ON CONFLICT (clinic_id, lower(email)) WHERE deleted_at IS NULL AND email IS NOT NULL
    DO NOTHING
    RETURNING id INTO v_patient_id;

    -- Concurrent insert for the same email won the race: re-verify phone match
    -- before reusing the existing patient record (never overwrite name/phone).
    IF v_patient_id IS NULL THEN
      SELECT p.id, p.phone
      INTO v_existing_patient
      FROM public.patients p
      WHERE p.clinic_id = p_clinic_id
        AND lower(p.email) = v_normalized_email
        AND p.deleted_at IS NULL
      LIMIT 1;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'CONFLICT: Unable to resolve patient record. Please try again.';
      END IF;

      IF regexp_replace(COALESCE(v_existing_patient.phone, ''), '\D', '', 'g') <> v_phone_digits
         OR v_phone_digits = '' THEN
        RAISE EXCEPTION 'CONFLICT: A patient record with this email already exists. Please sign in to the patient portal or contact the clinic to book';
      END IF;
      v_patient_id := v_existing_patient.id;
    END IF;
  END IF;

  -- 9. Insert appointment atomically with patient creation
  v_appointment_status := CASE WHEN p_booking_type = 'instant' THEN 'confirmed' ELSE 'requested' END;

  INSERT INTO public.appointments (
    clinic_id, patient_id, treatment_id, dentist_membership_id,
    booking_type, starts_at, ends_at, status, patient_notes
  ) VALUES (
    p_clinic_id, v_patient_id, p_treatment_id, p_dentist_membership_id,
    p_booking_type, p_starts_at, v_ends_at, v_appointment_status, p_patient_notes
  )
  RETURNING id INTO v_appointment_id;

  -- 10. Audit log
  INSERT INTO public.clinic_activity_logs (
    clinic_id, actor_user_id, action, entity_type, entity_id, summary
  ) VALUES (
    p_clinic_id, NULL,
    CASE WHEN p_booking_type = 'instant' THEN 'appointment.instant_booked' ELSE 'appointment.requested' END,
    'appointment', v_appointment_id,
    p_full_name || ' ' || CASE WHEN p_booking_type = 'instant' THEN 'booked' ELSE 'requested' END || ' ' || v_treatment.name
  );

  -- 11. Return appointment
  RETURN QUERY
  SELECT a.id, a.patient_id, a.booking_type, a.starts_at, a.ends_at, a.status
  FROM public.appointments a
  WHERE a.id = v_appointment_id;

EXCEPTION
  WHEN sqlstate '23P01' THEN
    RAISE EXCEPTION 'CONFLICT: This time slot was just booked. Please choose another available time';
  WHEN OTHERS THEN
    RAISE;
END;
$$;

REVOKE ALL ON FUNCTION public.book_appointment(
  UUID, UUID, UUID, TIMESTAMPTZ, TEXT, TEXT, TEXT, TEXT, public.booking_type, TEXT
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.book_appointment(
  UUID, UUID, UUID, TIMESTAMPTZ, TEXT, TEXT, TEXT, TEXT, public.booking_type, TEXT
) TO service_role;

-- ----------------------------------------------------------------------------
-- DB-03: Fix public.claim_webhook_event() return semantics (0022)
-- ----------------------------------------------------------------------------
-- Returns TRUE if newly inserted OR transitioned from 'failed' -> 'pending'.
-- Returns FALSE (never NULL) if already 'pending', 'processed', or 'ignored'.
CREATE OR REPLACE FUNCTION public.claim_webhook_event(
  p_event_id TEXT,
  p_event_type TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_claimed BOOLEAN := FALSE;
BEGIN
  INSERT INTO public.webhook_events (id, event_type, status, processed_at)
  VALUES (p_event_id, p_event_type, 'pending', NULL)
  ON CONFLICT (id) DO UPDATE
  SET status = 'pending',
      retry_count = webhook_events.retry_count + 1,
      last_error = NULL,
      updated_at = now()
  WHERE webhook_events.status = 'failed'
  RETURNING TRUE INTO v_claimed;

  RETURN COALESCE(v_claimed, FALSE);
END;
$$;

REVOKE ALL ON FUNCTION public.claim_webhook_event(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_webhook_event(TEXT, TEXT) TO service_role;

-- DB-09: Allow NULL processed_at for pending/failed webhook rows.
ALTER TABLE public.webhook_events
  ALTER COLUMN processed_at DROP NOT NULL,
  ALTER COLUMN processed_at DROP DEFAULT;

-- ----------------------------------------------------------------------------
-- DB-04: Enable RLS & lock down public.audit_outbox (0024)
-- ----------------------------------------------------------------------------
ALTER TABLE public.audit_outbox ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.audit_outbox FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.retry_audit_outbox(
  p_max_attempts INTEGER DEFAULT 5,
  p_batch_size INTEGER DEFAULT 100
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_processed INTEGER := 0;
  v_row RECORD;
BEGIN
  FOR v_row IN
    SELECT id, target_table, payload, attempts
    FROM public.audit_outbox
    WHERE resolved_at IS NULL
      AND attempts < p_max_attempts
    ORDER BY created_at
    LIMIT p_batch_size
    FOR UPDATE SKIP LOCKED
  LOOP
    BEGIN
      IF v_row.target_table = 'clinic_activity_logs' THEN
        INSERT INTO public.clinic_activity_logs (
          clinic_id, actor_user_id, action, entity_type, entity_id, summary
        ) VALUES (
          (v_row.payload->>'clinic_id')::UUID,
          NULLIF(v_row.payload->>'actor_user_id', '')::UUID,
          v_row.payload->>'action',
          v_row.payload->>'entity_type',
          NULLIF(v_row.payload->>'entity_id', '')::UUID,
          v_row.payload->>'summary'
        );
      ELSIF v_row.target_table = 'account_security_events' THEN
        INSERT INTO public.account_security_events (
          user_id, event_type, metadata
        ) VALUES (
          (v_row.payload->>'user_id')::UUID,
          v_row.payload->>'event_type',
          COALESCE(v_row.payload->'metadata', '{}'::jsonb)
        );
      END IF;

      UPDATE public.audit_outbox
      SET resolved_at = now()
      WHERE id = v_row.id;

      v_processed := v_processed + 1;
    EXCEPTION WHEN OTHERS THEN
      UPDATE public.audit_outbox
      SET attempts = attempts + 1,
          last_attempt_at = now(),
          error_code = SQLSTATE,
          error_message = SQLERRM
      WHERE id = v_row.id;
    END;
  END LOOP;

  RETURN v_processed;
END;
$$;

REVOKE ALL ON FUNCTION public.retry_audit_outbox(INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.retry_audit_outbox(INTEGER, INTEGER) TO service_role;

-- ----------------------------------------------------------------------------
-- DB-05: Fix multi-clinic / wrong-column subscriptions_owner_read (0020)
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- DB-06: Restore verification guardrails & search_path in guard_clinic_sensitive_columns()
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_clinic_sensitive_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF NOT public.auth_is_platform_admin() THEN
    IF NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id
       OR NEW.subscription_id IS DISTINCT FROM OLD.subscription_id
       OR NEW.deleted_at IS DISTINCT FROM OLD.deleted_at
       OR NEW.status IS DISTINCT FROM OLD.status THEN
      RAISE EXCEPTION 'Clinic status, subscription, ownership, and deletion state are managed server-side only.';
    END IF;

    IF NEW.verification_reviewed_at IS DISTINCT FROM OLD.verification_reviewed_at
       OR NEW.verification_reviewed_by IS DISTINCT FROM OLD.verification_reviewed_by
       OR NEW.verification_notes IS DISTINCT FROM OLD.verification_notes
       OR (
         NEW.verification_status IS DISTINCT FROM OLD.verification_status
         AND NEW.verification_status NOT IN ('unverified', 'pending')
       )
       OR (
         NEW.verification_status IS DISTINCT FROM OLD.verification_status
         AND NOT public.auth_has_clinic_role(OLD.id, ARRAY['owner', 'manager']::public.clinic_role[])
       ) THEN
      RAISE EXCEPTION 'Only the Platform Administrator may record a clinic verification decision.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_clinic_sensitive_columns() FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- DB-07: Harden clinic-assets storage mutating policies (match 0019 pattern)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Owners/managers upload clinic assets" ON storage.objects;
DROP POLICY IF EXISTS "Owners/managers update clinic assets" ON storage.objects;
DROP POLICY IF EXISTS "Owners/managers delete clinic assets" ON storage.objects;

CREATE POLICY "Owners/managers upload clinic assets"
ON storage.objects FOR INSERT
WITH CHECK (
  bucket_id = 'clinic-assets'
  AND CASE
    WHEN (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN public.auth_has_clinic_role(
      ((storage.foldername(name))[1])::uuid,
      ARRAY['owner','manager']::public.clinic_role[]
    )
    ELSE false
  END
);

CREATE POLICY "Owners/managers update clinic assets"
ON storage.objects FOR UPDATE
USING (
  bucket_id = 'clinic-assets'
  AND CASE
    WHEN (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN public.auth_has_clinic_role(
      ((storage.foldername(name))[1])::uuid,
      ARRAY['owner','manager']::public.clinic_role[]
    )
    ELSE false
  END
)
WITH CHECK (
  bucket_id = 'clinic-assets'
  AND CASE
    WHEN (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN public.auth_has_clinic_role(
      ((storage.foldername(name))[1])::uuid,
      ARRAY['owner','manager']::public.clinic_role[]
    )
    ELSE false
  END
);

CREATE POLICY "Owners/managers delete clinic assets"
ON storage.objects FOR DELETE
USING (
  bucket_id = 'clinic-assets'
  AND CASE
    WHEN (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN public.auth_has_clinic_role(
      ((storage.foldername(name))[1])::uuid,
      ARRAY['owner','manager']::public.clinic_role[]
    )
    ELSE false
  END
);

-- ----------------------------------------------------------------------------
-- DB-08: Harden trigger-only functions search_path & client execute revokes
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
BEGIN
  -- Allow ONLY the FK ON DELETE SET NULL transition triggered by parent deletion.
  IF TG_OP = 'UPDATE'
     AND pg_trigger_depth() > 1
     AND OLD.actor_user_id IS NOT NULL
     AND NEW.actor_user_id IS NULL
     AND OLD.clinic_id = NEW.clinic_id
     AND OLD.action = NEW.action
     AND OLD.entity_type = NEW.entity_type
     AND OLD.entity_id IS NOT DISTINCT FROM NEW.entity_id
     AND OLD.summary = NEW.summary
     AND OLD.created_at = NEW.created_at THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'clinic_activity_logs is append-only; UPDATE and DELETE are prohibited.';
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_audit_log_mutation() FROM PUBLIC, anon, authenticated;

-- Allow retry_audit_outbox() (running without an end-user JWT, auth.uid() IS NULL)
-- to update retry metadata / resolved_at while keeping core audit payload immutable.
CREATE OR REPLACE FUNCTION public.prevent_audit_outbox_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND auth.uid() IS NULL
     AND OLD.id = NEW.id
     AND OLD.target_table = NEW.target_table
     AND OLD.payload = NEW.payload
     AND OLD.created_at = NEW.created_at THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'audit_outbox core payload is append-only; DELETE and arbitrary UPDATE are prohibited.';
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_audit_outbox_mutation() FROM PUBLIC, anon, authenticated;

-- Explicitly revoke anon/authenticated EXECUTE on 0021 SECURITY DEFINER RPCs
-- (0021 only revoked FROM PUBLIC, leaving Supabase default grants in place).
REVOKE ALL ON FUNCTION public.reschedule_appointment(
  UUID, UUID, TIMESTAMPTZ, UUID, public.appointment_status, TEXT, UUID
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reschedule_appointment(
  UUID, UUID, TIMESTAMPTZ, UUID, public.appointment_status, TEXT, UUID
) TO service_role;

REVOKE ALL ON FUNCTION public.create_clinic_with_defaults(
  UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_clinic_with_defaults(
  UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN
) TO service_role;

REVOKE ALL ON FUNCTION public.is_valid_appointment_transition(
  public.appointment_status, public.appointment_status
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_valid_appointment_transition(
  public.appointment_status, public.appointment_status
) TO service_role;
