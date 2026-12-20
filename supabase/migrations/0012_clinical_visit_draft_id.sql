-- ============================================================================
-- COAX V1 — Migration 0012: DB-Backed Clinical Visit Draft Idempotency
-- ============================================================================
-- Replaces per-isolate in-memory draftId caching (non-persistent across
-- Cloudflare Workers isolates) with a clinic-scoped unique partial index.
-- ============================================================================

ALTER TABLE public.clinical_visits
  ADD COLUMN IF NOT EXISTS draft_id UUID;

CREATE UNIQUE INDEX IF NOT EXISTS idx_clinical_visits_clinic_draft_id
  ON public.clinical_visits (clinic_id, draft_id)
  WHERE draft_id IS NOT NULL;
