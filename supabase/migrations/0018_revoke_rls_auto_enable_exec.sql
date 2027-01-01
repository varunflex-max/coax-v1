-- ============================================================================
-- COAX V1 — Migration 0018: Revoke client EXECUTE on public.rls_auto_enable()
-- ============================================================================
-- public.rls_auto_enable() is an event trigger function (SECURITY DEFINER).
-- Clients (anon / authenticated) must not be able to invoke it via PostgREST RPC.
-- Safe and idempotent to run on top of 0001–0017.

DO $$
BEGIN
  IF to_regprocedure('public.rls_auto_enable()') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC;
    REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM anon;
    REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM authenticated;
  END IF;
END;
$$;
