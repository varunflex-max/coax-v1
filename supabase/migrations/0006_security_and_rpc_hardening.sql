-- COAX V1: Stage 16 Security & Concurrency Hardening
-- 1. Restrict subscriptions RLS to SELECT-only for owners (mutations via service_role only)
-- 2. Enforce UNIQUE (owner_user_id) on public.subscriptions
-- 3. Harden clinics_owner_insert to verify subscription ownership, active/trialing status, and clinic_limit
-- 4. Prevent duplicate patient rows per clinic+email via unique partial index
-- 5. Atomic PostgreSQL rate limiter RPC

DROP POLICY IF EXISTS subscriptions_owner_all ON public.subscriptions;
CREATE POLICY subscriptions_owner_select ON public.subscriptions
  FOR SELECT USING (owner_user_id = auth.uid());

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'subscriptions_owner_user_id_unique'
  ) THEN
    ALTER TABLE public.subscriptions
      ADD CONSTRAINT subscriptions_owner_user_id_unique UNIQUE (owner_user_id);
  END IF;
END $$;

DROP POLICY IF EXISTS clinics_owner_insert ON public.clinics;
CREATE POLICY clinics_owner_insert ON public.clinics
  FOR INSERT WITH CHECK (
    owner_user_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.subscriptions s
      WHERE s.id = subscription_id
        AND s.owner_user_id = auth.uid()
        AND s.status IN ('trialing', 'active')
        AND (
          SELECT COUNT(*)
          FROM public.clinics c
          WHERE c.owner_user_id = auth.uid()
            AND c.deleted_at IS NULL
        ) < s.clinic_limit
    )
  );

CREATE UNIQUE INDEX IF NOT EXISTS idx_patients_clinic_email_unique
  ON public.patients (clinic_id, lower(email))
  WHERE deleted_at IS NULL AND email IS NOT NULL;

CREATE OR REPLACE FUNCTION public.check_rate_limit(
  p_key TEXT,
  p_max_requests INTEGER DEFAULT 10,
  p_window_ms INTEGER DEFAULT 60000
)
RETURNS TABLE(allowed BOOLEAN, remaining INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := now();
  v_reset TIMESTAMPTZ := v_now + (p_window_ms || ' milliseconds')::INTERVAL;
  v_count INTEGER;
BEGIN
  INSERT INTO public.rate_limits (key, request_count, window_reset_at)
  VALUES (p_key, 1, v_reset)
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

  IF v_count > p_max_requests THEN
    RETURN QUERY SELECT FALSE, 0;
  ELSE
    RETURN QUERY SELECT TRUE, GREATEST(0, p_max_requests - v_count);
  END IF;
END;
$$;
