# COAX V1 — API & External Integrations Reference

**Document Stage:** Stage 9 — API & Third-Party Integrations  
**Authoritative References:** [coax-v1.md](file:///c:/Users/sanuv/Desktop/New%20folder/coax-v1.md) · [COAX-V1-PRD.md](file:///c:/Users/sanuv/Desktop/New%20folder/COAX-V1-PRD.md) · [COAX-V1-ARCHITECTURE.md](file:///c:/Users/sanuv/Desktop/New%20folder/COAX-V1-ARCHITECTURE.md)

---

## 1. Internal REST API Endpoints

All endpoints return JSON `{ ok: true, data }` or `{ ok: false, error: { code, message, fieldErrors? } }`.

| Endpoint | Methods | Auth & RBAC | Purpose & Backend Service |
|---|---|---|---|
| `/api/health` | `GET` | Public | Service health check |
| `/api/auth/callback` | `GET` | Public (PKCE) | Exchanges Supabase Auth code for HTTP-only session cookies |
| `/api/onboarding/owner` | `POST` | Authenticated User | Starts 7-day trial or registers clinic (1–5 cap) (`subscriptions`, `clinics`) |
| `/api/onboarding/staff` | `POST` | Authenticated User | Redeems single-use, role-bound registration code (`staff`) |
| `/api/clinics/[clinicId]/slots` | `GET` | Public | Computes available appointment slots (`scheduling`) |
| `/api/clinics/[clinicId]/bookings` | `POST` | Public (Rate-limited) | Creates instant or approval-based booking (`appointments`) |
| `/api/clinics/[clinicId]/appointments/[appointmentId]` | `PATCH` | Clinic Auth + `appointments:write` | Confirms, checks in, completes, cancels, or reschedules |
| `/api/clinics/[clinicId]/patients` | `GET`, `POST` | Clinic Auth + `patients:read/write` | Lists/searches or creates clinic-scoped patients (`patients`) |
| `/api/clinics/[clinicId]/clinical-visits` | `GET`, `POST` | Clinic Auth + `clinical_notes:read/write` | Lists/creates manual **SOAP** visits (Receptionist & Platform Admin blocked) |
| `/api/clinics/[clinicId]/staff` | `POST`, `DELETE` | Owner / Manager (`staff:manage`) | Generates or revokes 7-day role-bound invite codes |
| `/api/clinics/[clinicId]/website` | `PATCH`, `POST` | Owner / Manager (`website:manage`, `treatments:manage`) | Updates website config or treatment catalogue |
| `/api/platform-admin/clinics` | `GET`, `PATCH` | Platform Admin (`is_platform_admin`) | Lists clinics/subscriptions & suspends/reactivates clinics |
| `/api/webhooks/razorpay` | `POST` | HMAC-SHA256 Signature | Idempotent Razorpay subscription webhook processor |
| `/api/cron/appointment-reminders` | `GET` | `Bearer CRON_SECRET` | Dispatches 24-hour appointment reminders via Resend (invoked by the Cloudflare Worker Cron Trigger) |

---

## 2. External Integrations

### 2.1 Supabase (Auth, PostgreSQL + RLS, Storage)
- **Credentials:** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (server-only).
- **Security:** User operations execute under cookie-bound JWT + RLS; system webhooks/cron/guest matching use `createSupabaseAdminClient()` strictly on the server.

### 2.2 Resend (Transactional Email)
- **Credentials:** `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `RESEND_FROM_NAME` (server-only; `RESEND_API_KEY` is required by the production readiness guard in `src/lib/env.ts`).
- **Adapter:** `src/lib/resend/client.ts` uses native `fetch` to `https://api.resend.com/emails` with a 10s timeout and explicit retryable/permanent failure handling.
- **Templates (`src/modules/notifications/service.ts`):** Staff invite, booking request received, appointment confirmed, cancelled/rescheduled, and 24-hour reminder.
- **Privacy & Reliability:** Never includes clinical notes or medical conditions; uses `withBoundedRetry()` and distinguishes `accepted`, `failed`, and `skipped` (when unconfigured).

### 2.3 Razorpay (USD Subscription Billing)
- **Credentials:** `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (server-only).
- **Security & Idempotency:** `/api/webhooks/razorpay` verifies `x-razorpay-signature` via `crypto.timingSafeEqual` and deduplicates events against `public.webhook_events`.

### 2.4 Cloudflare Workers (Hosting & Cron)
- **Config:** `wrangler.jsonc` (`worker.ts` entrypoint, static assets binding, `WORKER_SELF_REFERENCE`, hourly Cron Trigger `0 * * * *`) and `open-next.config.ts`.
- **Cron:** the Worker `scheduled` handler invokes `/api/cron/appointment-reminders` internally with `Authorization: Bearer $CRON_SECRET`. No external scheduler is used.
- **Secrets:** configured as Worker env/secrets; local Worker preview reads `.dev.vars` (git-ignored).
