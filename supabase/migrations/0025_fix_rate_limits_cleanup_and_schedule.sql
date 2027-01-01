-- ============================================================================
-- COAX V1 — Migration 0025: Fix rate_limits cleanup column + pg_cron schedules
-- ============================================================================
-- Fixes M-04: cleanup_rate_limits() referenced wrong column (window_start vs window_reset_at)
-- Fixes M-05: Enables pg_cron schedule for cleanup_webhook_events()
-- Safe to run idempotently on top of 0001-0024.

-- 1. Fix cleanup_rate_limits() column reference (M-04)
-- The rate_limits table uses window_reset_at (0002 line 228), not window_start.
DROP FUNCTION IF EXISTS public.cleanup_rate_limits();
CREATE OR REPLACE FUNCTION public.cleanup_rate_limits()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  deleted_count INTEGER;
BEGIN
  DELETE FROM public.rate_limits
  WHERE window_reset_at < now() - interval '1 day';
  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$;

REVOKE ALL ON FUNCTION public.cleanup_rate_limits() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_rate_limits() TO service_role;

-- 2. Schedule cleanup_rate_limits() daily at 03:00 UTC (M-04)
-- Requires pg_cron extension enabled in Supabase dashboard.
-- If pg_cron is not available, this will no-op gracefully.
DO $$
BEGIN
  PERFORM cron.unschedule('rate-limits-cleanup');
EXCEPTION WHEN undefined_function THEN
  -- pg_cron not installed; ignore
  NULL;
END $$;

DO $$
BEGIN
  PERFORM cron.schedule('rate-limits-cleanup', '0 3 * * *', 'SELECT public.cleanup_rate_limits();');
EXCEPTION WHEN undefined_function THEN
  -- pg_cron not installed; ignore
  NULL;
END $$;

-- 3. Schedule cleanup_webhook_events() daily at 03:00 UTC (M-05)
-- The function already preserves payment:% markers (0014 line 30).
DO $$
BEGIN
  PERFORM cron.unschedule('webhook-events-cleanup');
EXCEPTION WHEN undefined_function THEN
  NULL;
END $$;

DO $$
BEGIN
  PERFORM cron.schedule('webhook-events-cleanup', '0 3 * * *', 'SELECT public.cleanup_webhook_events();');
EXCEPTION WHEN undefined_function THEN
  NULL;
END $$;

-- ============================================================================
-- Rollback (for reference — do not run unless reverting)
-- ============================================================================
-- SELECT cron.unschedule('rate-limits-cleanup');
-- SELECT cron.unschedule('webhook-events-cleanup');
-- DROP FUNCTION IF EXISTS public.cleanup_rate_limits();
-- Revert to 0015 version (with bug):
-- CREATE OR REPLACE FUNCTION public.cleanup_rate_limits()
-- RETURNS INTEGER
-- LANGUAGE plpgsql
-- SECURITY DEFINER
-- SET search_path = public, pg_temp
-- AS $$
-- DECLARE
--   deleted_count INTEGER;
-- BEGIN
--   DELETE FROM public.rate_limits
--   WHERE window_start < now() - interval '1 day';
--   GET DIAGNOSTICS deleted_count = ROW_COUNT;
--   RETURN deleted_count;
-- END;
-- $$;
