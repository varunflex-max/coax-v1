# COAX V1 Operations Runbook

This runbook covers the production setup, deployment, and incident response for COAX V1. The approved runtime services are **Supabase** (PostgreSQL, Auth, Storage), **Razorpay** (USD subscriptions), **Resend** (transactional email), and **Cloudflare Workers** (hosting + hourly Cron Trigger). Never paste secret values into this file, tickets, chat, or logs.

## Repository architecture implemented

- **Supabase / auth:** Supabase Auth cookies and PKCE callback (`/api/auth/callback`), `/reset-password` recovery flow, RLS + storage policies in `supabase/migrations/`, and operational SQL scripts under `supabase/ops/`.
- **Razorpay:** browser checkout helper (`src/lib/razorpay/checkout.ts`) + server order/signature client (`src/lib/razorpay/client.ts`); CSP allows only the required Razorpay checkout origins; `/api/webhooks/razorpay` verifies HMAC signatures and records `webhook_events` only after successful processing; paid orders are re-fetched and validated before entitlements change.
- **Resend:** server-only adapter at `src/lib/resend/client.ts` (native `fetch` to `https://api.resend.com/emails`, 10s timeout, permanent 4xx vs retryable 429/5xx/network failures); `src/modules/notifications/service.ts` dispatches all transactional email through Resend; env validation lives in `src/lib/env.ts` (`RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `RESEND_FROM_NAME`); Resend API is server-only and not added to browser CSP.
- **Cloudflare Workers:** `wrangler.jsonc` defines the Worker, static assets binding, `WORKER_SELF_REFERENCE`, and the hourly Cron Trigger (`0 * * * *`). `worker.ts` exports the OpenNext fetch handler and a `scheduled` handler that invokes `/api/cron/appointment-reminders` internally with `Authorization: Bearer $CRON_SECRET`. `open-next.config.ts` uses the default no-op cache configuration (no R2/D1/KV bindings required). No external scheduler or other hosting platform is used.

## Staging rollout checklist (migrations 0018–0025)

Before deploying to staging, verify and apply ALL unapplied migrations in strict numeric order:

1. **0018** `revoke_rls_auto_enable_exec.sql` — Revokes client EXECUTE on `public.rls_auto_enable()` (matches live Supabase)
2. **0019** `harden_patient_document_storage_policies.sql` — Recreates `patient-documents` Storage RLS via `auth_has_clinic_role`; excludes receptionist from clinical documents, allows dentist delete, enforces active-clinic/owner status semantics
3. **0020** `rls_mfa_entitlement_hardening.sql` — Adds `auth_is_aal2()`, `auth_email_confirmed()`, hardens `auth_has_clinic_role` with MFA/email/entitlement checks, hardens `auth_is_platform_admin`, removes `portal_user_id` from patient UPDATE policy
4. **0021** `transactional_rpcs_booking_reschedule_clinic.sql` — Atomic `book_appointment`, `reschedule_appointment`, `create_clinic_with_defaults` RPCs; extends exclusion constraint to cover `rescheduled` status
5. **0022** `razorpay_webhook_lifecycle_and_idempotency.sql` — Atomic idempotency via `claim_webhook_event`; webhook event status tracking (pending/processed/failed/ignored); payment event type enum
6. **0023** `fix_audit_log_append_only_trigger.sql` — Allows FK `ON DELETE SET NULL` transition (`actor_user_id` UUID→NULL) while blocking all other UPDATEs on `clinic_activity_logs`
7. **0024** `audit_outbox_and_retry.sql` — `audit_outbox` table for failed audit events; `enqueue_audit_outbox`/`retry_audit_outbox` functions; pg_cron schedule every 5 minutes
8. **0025** `fix_rate_limits_cleanup_and_schedule.sql` — Fixes `cleanup_rate_limits()` column reference (`window_reset_at`); adds pg_cron schedules for `cleanup_rate_limits` and `cleanup_webhook_events` daily at 03:00 UTC

**Apply command (Supabase CLI v3+):**  
1. Inspect pending migrations 0018–0025: `supabase db push --dry-run --remote`  
2. Apply to remote: `supabase db push --remote` (add `--yes` for unattended CI)  

**Apply command (Supabase CLI v2):**  
1. Inspect pending migrations 0018–0025: `supabase db push --dry-run`  
2. Apply to remote: `supabase db push` (add `--yes` for unattended CI)  

Each migration is idempotent and safe to run on top of 0001–0017.

**Verification after apply:**
- Cross-tenant RLS denial with two test clinics (owner A cannot read clinic B)
- Receptionist: reads patients, 0 clinical visits, direct clinical-visits API returns 403
- Owner locked-clinic access preserved (export window + billing management)
- Storage: owner upload/list/delete works for `patient-documents` and `clinic-assets`; receptionist denied
- Webhook idempotency: duplicate delivery returns `deduplicated: true`
- Audit outbox: failed inserts enqueue to `audit_outbox` and retry via pg_cron

---

## Manual setup checklist (external consoles)

### 1. Supabase

1. Record project refs/URLs and confirm organization MFA/least-privilege access (no secrets in the inventory).
2. Take and store encrypted pre-change dumps/Auth config snapshots before dashboard edits.
3. Set Auth Site URL to `NEXT_PUBLIC_APP_URL` and add narrow allowlisted redirects:
   - `https://<production-host>/api/auth/callback`
   - `http://localhost:3000/api/auth/callback` for local development
4. Apply migrations using the approved CLI workflow (v3: `supabase db push --dry-run --remote` then `supabase db push --remote --yes`; v2: `supabase db push --dry-run` then `supabase db push --yes`) and verify `supabase/ops/` scripts. Confirm RLS/storage policies with two test clinics.
5. Configure custom SMTP for Supabase Auth (confirmation, recovery, and invite templates) using your chosen SMTP provider, with its documented host/port, SMTP credentials, and a verified sender. Supabase Auth SMTP is configured separately from the application's Resend adapter (`RESEND_*`); verify the provider's sending limits and sender-domain authentication before launch.
6. Snapshot and update confirmation/recovery/invite email templates using supported variables. New Free projects created on/after 3 June 2026 may require custom SMTP/hook/paid plan before template edits.
7. Verify `public.cleanup_webhook_events()` and pg_cron availability using `supabase/ops/enable_webhook_cleanup_cron.sql`; if unavailable, schedule manual cleanup and track it.
8. Upgrade production to Pro before real clinic/patient data for backups, no-pause, and auth protections. Free projects have no automatic backups and can pause after 7 days of low activity.
9. Verify `/api/health`, `/api/health/ready`, cross-tenant RLS denial with two test clinics, service-role key absent from client bundles, and password reset end-to-end via `/reset-password`.

### 2. Razorpay

1. Confirm merchant KYC/activation, International Payments/USD eligibility, settlement/FX/fees, MFA, and test vs live accounts.
2. Configure a staging HTTPS webhook (not localhost) subscribed to events the code handles (`order.paid`, `payment.captured`; `subscription.*` only if Subscriptions API objects are introduced).
3. Store separate test/live `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` in Cloudflare Worker secrets/env. Never put live keys in preview/dev.
4. In test mode, verify Checkout opens with no CSP violation, payment success/failure/modal-close, direct verification, upgrade flow, duplicate delivery, and failure-then-retry. Capture any additional exact CSP origins observed rather than adding wildcards.
5. Before live cutover, run `supabase/ops/razorpay_reconciliation.sql` and record baseline. After live smoke test, confirm webhook 2xx, subscription state, `webhook_events` marker, and Razorpay dashboard delivery.
6. Refunds/chargebacks and `payment.failed` do not auto-change entitlements in V1; follow the manual finance runbook below.

### 3. Resend

1. **Compliance gate:** obtain written owner/legal acceptance of Resend's terms/DPA and data-processing posture before production patient email, or choose an alternative provider. This is not legal advice.
2. Create the Resend account, secure MFA, complete business profile, and verify the sending domain. Add the exact DNS records shown in Resend for domain verification, SPF, DKIM, and DMARC; do not guess values or copy real values into docs.
3. Create a dedicated server-only API key (`RESEND_API_KEY`) and store it in a password manager. If Supabase Auth uses a separate SMTP provider, store those SMTP credentials separately.
4. Set `RESEND_FROM_EMAIL` to a verified sender address and `RESEND_FROM_NAME` to the sender display name in each Cloudflare environment.
5. Run staging tests to internal recipients: all lifecycle templates, reminder cron, escaping, permanent 4xx, transient 429/5xx retry, quota, and sender verification. Retries can duplicate an email; keep max attempts bounded.

### 4. Cloudflare Workers / hosting & cron

1. Create/confirm the Cloudflare account, Workers Paid plan for production headroom, and `coax.com` zone access. Keep DNS/zone changes and provider cutovers change-controlled.
2. Set production/staging secrets with Wrangler (or the Cloudflare dashboard): all server-only values from `.env.example`, including `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `RESEND_FROM_NAME`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `CRON_SECRET`, and `STEP_UP_SECRET`. The production readiness guard in `src/lib/env.ts` fails closed when any variable in `REQUIRED_PRODUCTION_ENV_VARS` is missing: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RESEND_API_KEY`, `CRON_SECRET`, `STEP_UP_SECRET`. Provide `NEXT_PUBLIC_*` values at build time per environment.
3. Deploy with `npm run deploy` (builds OpenNext output and deploys the Worker). Local Worker preview uses `npm run preview` with `.dev.vars` copied from `.dev.vars.example` and populated locally.
4. Confirm the hourly Cron Trigger (`0 * * * *`) runs `/api/cron/appointment-reminders` with `Bearer CRON_SECRET`, runs once per hour, and stamps `reminder_sent_at` only when Resend accepts the message. Do not run another scheduler for the same route.
5. Route wildcard `*.coax.com` to the Worker and verify auth callbacks, middleware subdomain rewrites, Razorpay webhook delivery, health checks, and static asset headers (`public/_headers`).
6. Monitor Worker logs, cron errors, readiness failures, and Resend/Razorpay delivery consoles. Keep the previous known-good Worker deployment available for rollback.

## Rollback and incident quick reference

- **Resend outage/5xx/timeout:** failed reminder sends remain unstamped and can retry later. Do not mark failed sends as accepted. Restore provider service or roll back the Worker deployment to a known-good version; reconcile reminder state before re-enabling sends.
- **Razorpay webhook failure:** non-2xx responses are retried by Razorpay for up to 24 hours. Completion rows are inserted after processing, so retries can apply the event. Keep the same webhook secret when rolling back code and reconcile every paid order afterward using the reconciliation query.
- **Payment already paid but entitlement not applied:** after restoring DB/provider health, inspect `subscriptions`, `webhook_events`, and Razorpay payment/order; replay the webhook from the Razorpay dashboard or apply an audited service-role correction. Never delete `webhook_events` markers casually.
- **Pending tier upgrade blocks a new upgrade checkout:** creating a mid-cycle upgrade sets `subscriptions.pending_clinic_limit`, and a different-tier checkout is refused while one is pending (an abandoned Razorpay modal leaves it set). To unblock manually, verify in Razorpay that no unpaid order for the pending tier needs completion, then clear it with an audited service-role update (`UPDATE public.subscriptions SET pending_clinic_limit = NULL WHERE id = ...`) and record the operator/action in the finance log. Direct-checkout redemption claims live in `webhook_events` as `payment:<payment_id>`; they are released automatically when entitlement writes fail, so only delete those rows manually if the release itself failed and the payment is proven unredeemed.
- **Suspected secret leak:** revoke/rotate the affected Supabase service-role key, Razorpay key pair/webhook secret, Resend API key (and any separate Supabase Auth SMTP credentials), or `CRON_SECRET` in its console; update Cloudflare secrets/Supabase SMTP; redeploy; audit logs and sends; notify the owner.
- **Password reset link fails:** confirm Supabase redirect allowlist includes `/api/auth/callback`, Site URL matches `NEXT_PUBLIC_APP_URL`, and Supabase custom SMTP delivered the recovery email. Use `/onboarding/owner` reset mode to request a fresh link.
- **Reminder cron fails:** inspect Cloudflare Cron Trigger logs and confirm `CRON_SECRET` is set on the Worker; verify `/api/cron/appointment-reminders` returns 2xx when invoked with the same Bearer token. Avoid duplicate schedulers while diagnosing.
- **Deployment rollback:** use the Cloudflare Workers deployment history to roll back to the previous known-good version; keep DNS/zone settings unchanged during application rollback.

## Remaining owner decisions

- Resend compliance/legal acceptance and verified sender domain (DNS/SPF/DKIM/DMARC).
- Supabase production plan (Pro at launch recommended).
- Razorpay finance/KYC/USD eligibility and refund/renewal policy.
- Privacy/legal review for dental/patient data processing and provider agreements.
