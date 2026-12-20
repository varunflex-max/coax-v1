-- ============================================================================
-- COAX V1 — Migration 0013: Payments History & Self-Serve Cancellation Flag
-- ============================================================================
-- 1. Creates public.payments (owner SELECT-only, service_role writes) for
--    durable billing receipts/invoices and audit reconciliation.
-- 2. Adds cancel_at_period_end on public.subscriptions so owners can cancel
--    self-serve while retaining access through the paid current_period_end.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id UUID REFERENCES public.subscriptions(id) ON DELETE SET NULL,
  owner_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  razorpay_order_id TEXT NOT NULL,
  razorpay_payment_id TEXT NOT NULL UNIQUE,
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency = 'USD'),
  plan_type TEXT NOT NULL CHECK (plan_type IN ('monthly', 'six_month')),
  clinic_limit INTEGER NOT NULL CHECK (clinic_limit BETWEEN 1 AND 5),
  kind TEXT NOT NULL CHECK (kind IN ('subscription', 'upgrade')),
  status TEXT NOT NULL DEFAULT 'paid' CHECK (status IN ('paid', 'refunded', 'failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payments_owner_created
  ON public.payments (owner_user_id, created_at DESC);

ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS payments_owner_select ON public.payments;
CREATE POLICY payments_owner_select ON public.payments
  FOR SELECT USING (owner_user_id = auth.uid() OR public.auth_is_platform_admin());

REVOKE INSERT, UPDATE, DELETE ON public.payments FROM anon, authenticated;

ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS cancel_at_period_end BOOLEAN NOT NULL DEFAULT false;
