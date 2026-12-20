-- COAX V1 operational SQL: Razorpay reconciliation (read-only)
--
-- Compare recent webhook activity with subscription state. Run in the
-- Supabase SQL editor as a service-role/read-only operator and export results
-- to the finance reconciliation log. No secrets are stored in this file.

-- Active/trialing subscriptions near or past period end (manual renewal check).
SELECT
  s.id,
  s.plan_type,
  s.clinic_limit,
  s.status,
  s.current_period_end,
  s.updated_at
FROM public.subscriptions s
WHERE s.status IN ('active', 'trialing', 'past_due')
ORDER BY s.current_period_end NULLS FIRST;

-- Recent payment/webhook idempotency markers.
SELECT
  id,
  event_type,
  processed_at,
  updated_at
FROM public.webhook_events
WHERE id LIKE 'payment:%'
   OR event_type IN ('order.paid', 'payment.captured', 'payment.failed')
ORDER BY processed_at DESC
LIMIT 100;

-- Clinics that are locked while still attached to a non-cancelled subscription.
SELECT
  c.id,
  c.slug,
  c.status,
  s.status AS subscription_status,
  s.current_period_end
FROM public.clinics c
JOIN public.subscriptions s ON s.id = c.subscription_id
WHERE c.deleted_at IS NULL
  AND c.status = 'locked'
  AND s.status IN ('active', 'trialing')
ORDER BY c.created_at DESC;
