-- ============================================================================
-- COAX V1 — Migration 0007: Webhook Events TTL & Cleanup
-- ============================================================================
-- Adds TTL support for webhook_events to prevent unbounded growth.

ALTER TABLE public.webhook_events
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- Index for efficient cleanup
CREATE INDEX IF NOT EXISTS idx_webhook_events_created_at ON public.webhook_events(created_at);

-- Function to clean up old webhook events (older than 90 days)
CREATE OR REPLACE FUNCTION public.cleanup_webhook_events()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  deleted_count INTEGER;
BEGIN
  DELETE FROM public.webhook_events
  WHERE created_at < now() - interval '90 days';
  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$;

-- Optional: pg_cron job (requires pg_cron extension enabled in Supabase dashboard)
-- SELECT cron.schedule('webhook-events-cleanup', '0 3 * * *', 'SELECT public.cleanup_webhook_events();');

-- Grant execute to service_role for cron job
GRANT EXECUTE ON FUNCTION public.cleanup_webhook_events() TO service_role;