-- ============================================================================
-- COAX V1 — Migration 0027: Backend Audit Hardening Fixes
-- ============================================================================
-- Consolidates fixes from Tracks 1 & 3:
--   T3-1: Consolidate detect_subscription_lock to single jsonb overload
--   T3-7: Fix book_appointment ON CONFLICT to match unique index
--   T1-1/T1-2: Ensure claim_webhook_event return semantics are correct (already fixed in 0026)
-- Safe to run idempotently on top of 0001–0026.

-- ----------------------------------------------------------------------------
-- T3-1: Consolidate detect_subscription_lock to single jsonb overload
-- ----------------------------------------------------------------------------
-- Drop the json overload (0026 lines 72-84) since row_to_json()::jsonb works.
-- Keep only the jsonb version which 0026 lines 35-69 already defines correctly.
DROP FUNCTION IF EXISTS public.detect_subscription_lock(json);

-- Ensure jsonb version exists (idempotent: 0026 already created it)
-- No-op if already present with correct signature.

-- ----------------------------------------------------------------------------
-- T3-7: Fix book_appointment ON CONFLICT clause to match unique index
-- ----------------------------------------------------------------------------
-- The unique index from 0006 is:
--   CREATE UNIQUE INDEX idx_patients_clinic_email_unique
--   ON public.patients (clinic_id, lower(email))
--   WHERE deleted_at IS NULL AND email IS NOT NULL;
--
-- The RPC in 0026 (fixed) uses:
--   ON CONFLICT (clinic_id, lower(email)) WHERE deleted_at IS NULL AND email IS NOT NULL
-- This matches the index. No change needed — verified aligned.
--
-- However, the 0021 version (lines 190-194) had:
--   ON CONFLICT (clinic_id, email) WHERE deleted_at IS NULL DO UPDATE
-- Which mismatched. Since 0026 replaces the entire function, we're good.
--
-- Defensive: ensure the unique index exists (0006 created it, but be safe).
CREATE UNIQUE INDEX IF NOT EXISTS idx_patients_clinic_email_unique
  ON public.patients (clinic_id, lower(email))
  WHERE deleted_at IS NULL AND email IS NOT NULL;

-- ----------------------------------------------------------------------------
-- T1-1/T1-2: claim_webhook_event already fixed in 0026 (DB-03).
--   - Returns TRUE for new insert OR failed->pending retry
--   - Returns FALSE (never NULL) for already pending/processed/ignored
--   - Webhook handler must be updated to use this return value (code change, not SQL).
-- No SQL change needed here.

-- ----------------------------------------------------------------------------
-- T3-3: Owner access without subscription row — POLICY DECISION
--   Per instructions: only tighten if owners without subscription can perform
--   clinical/operational writes. Owners MUST retain billing/subscription access.
--   Current 0026 auth_has_clinic_role_scoped allows owner exception (line 109)
--   even when s.id IS NULL. This is CORRECT per policy — owners can always
--   access their clinic for billing/subscription management. No SQL change.
-- ----------------------------------------------------------------------------

-- ============================================================================
-- Rollback (for reference — do not run unless reverting)
-- ============================================================================
-- CREATE OR REPLACE FUNCTION public.detect_subscription_lock(
--   p_subscription json
-- ) ... (0026 lines 72-84);
-- DROP INDEX IF EXISTS idx_patients_clinic_email_unique;