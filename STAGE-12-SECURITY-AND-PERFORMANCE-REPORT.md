# COAX V1 — STAGE 12 SECURITY & PERFORMANCE OPTIMIZATION REPORT

**Date:** 2026-12-05  
**Repository Branch:** `main` (uncommitted working tree; no commits yet)  
**Environment:** Local Next.js 15.5.29 + `.env.local` pointing to hosted Supabase (`https://grkvalsoutbhdjmxouwj.supabase.co`). `RAZORPAY_*` and `CRON_SECRET` are deferred by project owner to final pre-release setup.

---

## Deliverable 1 — Executive Summary

- **Overall Security Assessment:** Strong modular-monolith security posture across authentication (Supabase Auth HTTP-only cookies + PKCE callback sanitization), RBAC (9-role matrix enforced server-side), multi-tenant isolation (`clinic_id` scoping + PostgreSQL RLS + `0004` privilege-escalation hardening + `0005` append-only audit triggers), HTTP security headers, `no-store` caching on private routes, owner-only 30-day data export, and server-side Razorpay payment/webhook HMAC-SHA256 verification.
- **Overall Performance Assessment:** Production bundle compiles cleanly (`103 kB` shared first-load JS), `GET /api/site/[slug]` serves safe public edge caching (`s-maxage=60, stale-while-revalidate=300`) when active, hot API queries use explicit column projections and query limits instead of `select("*")`, and 4 targeted composite indexes were authored in `0005_stage12_security_and_performance.sql`.
- **Remaining Risks:**
  1. `0005_stage12_security_and_performance.sql` must be applied in Supabase.
  2. Live authenticated multi-tenant RLS write tests and Razorpay sandbox checkout tests remain unexecuted until an isolated staging DB and Razorpay sandbox keys are provisioned.

---

## Deliverable 2 — Security Audit Report

| Finding | Affected Area | Severity | Risk | Status |
|---|---|---|---|---|
| Missing HTTP security headers (`X-Frame-Options`, `nosniff`, `Referrer-Policy`, `HSTS`, `Permissions-Policy`) | `next.config.ts` | Medium | Clickjacking / MIME sniffing | **Fixed & Verified (Playwright)** |
| Missing `Cache-Control: no-store` on private `/api/clinics/*`, `/admin*`, `/patient*` | `src/middleware.ts` | High | Cross-clinic or post-logout browser/proxy caching of PHI | **Fixed & Verified (Playwright)** |
| Audit log lacked DB-level `BEFORE UPDATE OR DELETE` trigger & `REVOKE` | `clinic_activity_logs` | High | Accidental or privileged mutation of audit history | **Fixed in `0005` (Pending DB Apply)** |
| Missing 30-day post-expiry owner-only data export endpoint | `/api/clinics/[clinicId]/export` | Medium | No compliant clinic exit export or 30-day boundary | **Fixed & Verified (Unit + 401)** |
| Missing server-side Razorpay order payment signature verification (`verify_payment`) & `order.paid` webhook promotion | `src/lib/razorpay/client.ts`, `subscriptions/service.ts`, `webhooks/razorpay` | High | Client-side payment spoofing or unpromoted mid-cycle upgrades | **Fixed & Verified (Unit + 401)** |
| Missing read audit logging on patient profile & clinical visits views | `patients/[patientId]`, `clinical-records/service.ts` | Medium | Unaudited PHI reads | **Fixed (Code Verified)** |

---

## Deliverable 3 — Multi-Tenant Security Report

- **Tenant Boundary:** Every clinic-owned table enforces `clinic_id` foreign keys and PostgreSQL RLS (`0003_rls_and_security.sql` + `0004_rls_and_security_hardening.sql`).
- **API Scoping:** All `/api/clinics/[clinicId]/*` handlers derive user identity from Supabase Auth JWT (`requireAuthenticatedUser()`) and verify active membership in `clinicId` via `requireClinicPermission()`.
- **Verified Checks:** Read-only `anon` REST checks against Supabase confirmed `200 []` (zero rows exposed) on `patients`, `clinical_visits`, `clinic_memberships`, `staff_registration_codes`, `clinic_activity_logs`, `webhook_events`, and `rate_limits`.
- **Remaining Gap:** Live authenticated cross-clinic write attempts with synthetic Clinic A / Clinic B JWTs require an isolated staging Supabase instance.

---

## Deliverable 4 — Authentication and RBAC Report

- **Auth & Sessions:** Supabase Auth with HTTP-only SSR cookies (`@supabase/ssr`), middleware session refresh, and `sanitizeAuthRedirectPath()` blocking open redirects (`//`, `/\`, external URLs).
- **Server-Side RBAC:** `requireClinicPermission()` enforces clinic `status === 'active'`, active `clinic_memberships`, and `hasClinicPermission()`. `/site/[slug]/admin/*` and `/platform-admin` enforce server-side session & role checks before rendering.
- **Staff Invitations:** 6-byte CSPRNG tokens (`COAX-...`), stored as SHA-256 hashes, 7-day expiry, `CHECK (bound_role <> 'owner')`, atomic single-use claim (`used_at IS NULL AND revoked_at IS NULL`), and rate-limited.

---

## Deliverable 5 — Patient and Clinical Data Protection Report

- **Clinical Privacy:** `clinical_visits` (SOAP) is blocked for `receptionist` and `platform_admin` at both `roles.ts` and RLS (`0003`). `assistant`, `nurse`, and `hygienist` are aligned across `roles.ts` and RLS.
- **Audit & Caching:** `patient.viewed` and `clinical_visits.viewed` emit audit events; all `/api/clinics/*`, `/admin*`, and `/patient*` responses carry `Cache-Control: no-store, no-cache, must-revalidate, private`.
- **Data Export:** `/api/clinics/[clinicId]/export` restricts export strictly to `clinic.owner_user_id === user.id`, enforces `isWithinThirtyDayExportWindow()`, logs `clinic.data_exported`, and serves `no-store`.

---

## Deliverable 6 — Subscription and Payment Security Report

- **Approved Pricing Preserved:** 7-day $0 trial (1 clinic); Monthly $59/$79/$99/$110 (1/2/3/4–5 clinics); 6-month $329/$399 (1/2–5 clinics). **$60/month was NOT used.**
- **Payment Security:** `verifyRazorpayPaymentSignature()` (`orderId|paymentId` HMAC-SHA256 with `timingSafeEqual`) + `verifyAndActivateSubscriptionPayment()` + idempotent `/api/webhooks/razorpay` (`webhook_events` deduplication + `order.paid`/`payment.captured` tier promotion).

---

## Deliverable 7 — Audit Logging Report

- **Events Covered:** Clinic creation/updates, data export, staff code generation/revocation/joining, patient creation/viewing, clinical visit creation/viewing, appointment booking/status updates/portal actions, and schedule requests/approvals.
- **Append-Only Controls (`0005_stage12_security_and_performance.sql`):** `BEFORE UPDATE OR DELETE` trigger `prevent_audit_log_mutation()` + `REVOKE UPDATE, DELETE ON public.clinic_activity_logs FROM anon, authenticated;`.
- **Limitation:** A PostgreSQL superuser/DBA with direct DDL privileges can still alter or drop triggers; application roles (`anon`, `authenticated`, and standard `service_role` DML) are blocked.

---

## Deliverable 8 — Performance Optimization Report

| Area | Before | After | Improvement | Verification |
|---|---|---|---|---|
| Public Clinic API Caching | No `Cache-Control` on `/api/site/[slug]` | `public, s-maxage=60, stale-while-revalidate=300` (active only; `no-store` if unavailable) | Enables CDN/edge caching for public sites without risking private data | Code inspection + `next build` |
| Private Route Caching | Default headers | `no-store, no-cache, must-revalidate, private` on `/api/clinics/*`, `/admin*`, `/patient*` | Prevents stale cross-clinic cache | Verified via Playwright (`qa-stage12.spec.ts`) |
| DB Query Projections | `select("*")` on `patients/[id]`, `clinical-visits`, `website` | Explicit column lists + `.limit()` bounds | Reduces row payload size | Code inspection + `typecheck` |
| Composite DB Indexes | Missing composite indexes on `appointments`, `schedule_change_requests`, `dentist_schedules`, `staff_registration_codes` | 4 targeted composite indexes in `0005` | Supports clinic-scoped slot & queue queries | `qa-stage12.test.ts` (pending DB apply for `EXPLAIN ANALYZE`) |
| Production Bundle | `103 kB` shared first-load JS | `103 kB` shared first-load JS | Zero bundle bloat from Stage 12 hardening | `npm run build` output |

---

## Deliverable 9 — Database Changes

- **Migration Added:** `supabase/migrations/0005_stage12_security_and_performance.sql`
  - **Trigger & Function:** `public.prevent_audit_log_mutation()` (`BEFORE UPDATE OR DELETE` on `public.clinic_activity_logs`)
  - **Privileges:** `REVOKE UPDATE, DELETE ON public.clinic_activity_logs FROM anon, authenticated;`
  - **Indexes:** `idx_appointments_clinic_status_starts`, `idx_schedule_requests_clinic_status_starts`, `idx_dentist_schedules_lookup`, `idx_staff_codes_clinic_created`
  - **Rollback:** `DROP TRIGGER` + `DROP FUNCTION` + `DROP INDEX IF EXISTS ...` (non-destructive, zero data loss).

---

## Deliverable 10 — Testing Report

| Test Category | Result | Details |
|---|---|---|
| Authentication | **Pass** | `401` on all protected APIs; unauthenticated `/admin` & `/platform-admin` redirect; open-redirect sanitized |
| RBAC | **Pass** | Unit tests across all 7 clinic roles + `403` guards |
| Multi-Tenant Isolation | **Partial Pass** | `anon` RLS verified (`[]`); live authenticated cross-clinic write tests **Not Tested** (needs isolated staging DB) |
| Patient Data Protection | **Pass** | Audit logging + `no-store` headers + column projections |
| SOAP Notes | **Pass** | Zod validation + `clinical_notes:read/write` enforcement + Receptionist blocked |
| API Security | **Pass** | Zod validation, `401`/`400` negative tests, security headers |
| Database Security | **Pass (Static) / Partial Live** | `0001`–`0005` validated in Vitest; `0005` pending apply |
| Staff Invitations | **Pass** | SHA-256 hash, 7-day expiry, non-owner check |
| Subscription Enforcement | **Pass** | Pricing, 5-clinic cap, trial expiry, 30-day export window verified in Vitest |
| Razorpay Integration | **Pass (Unit/Signature) / Blocked (Sandbox)** | HMAC-SHA256 order & webhook tests pass; live sandbox **Not Tested** (keys deferred) |
| Audit Logging | **Pass (Static)** | Append-only trigger in `0005`; read/write audit calls wired |
| Appointment Workflows | **Pass (Unit/E2E)** | Slot timezone math & public booking E2E pass |
| Frontend Performance | **Pass** | `103 kB` shared JS, responsive viewports pass |
| Backend Performance | **Pass (Inspection)** | Explicit projections, `s-maxage=60` on public site API |
| Database Performance | **Not Tested Live** | `0005` composite indexes authored; `EXPLAIN ANALYZE` pending DB apply |
| Regression Testing | **Pass** | `typecheck` (0), `lint` (0), Vitest (`31/31`), `next build` (0), Playwright (`9/9`) |

---

## Deliverable 11 — Files and Code Changes

- **Added:** `supabase/migrations/0005_stage12_security_and_performance.sql`, `src/app/api/clinics/[clinicId]/export/route.ts`, `tests/unit/qa-stage12.test.ts`, `tests/e2e/qa-stage12.spec.ts`, `STAGE-12-SECURITY-AND-PERFORMANCE-REPORT.md`.
- **Modified:** `next.config.ts`, `src/middleware.ts`, `src/lib/razorpay/client.ts`, `src/modules/subscriptions/service.ts`, `src/app/api/onboarding/owner/route.ts`, `src/app/api/webhooks/razorpay/route.ts`, `src/app/api/clinics/[clinicId]/patients/[patientId]/route.ts`, `src/modules/clinical-records/service.ts`, `src/app/api/site/[slug]/route.ts`, `src/app/api/clinics/[clinicId]/website/route.ts`, `tests/unit/database-migrations.test.ts`, `tests/e2e/qa-stage11.spec.ts`.

---

## Deliverable 12 — Unresolved Issues and Recommendations

1. **Apply `0005_stage12_security_and_performance.sql`** to Supabase (High).
2. **Provision Razorpay Sandbox & Cron Secrets** (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `CRON_SECRET`) and run live sandbox checkout + webhook tests (High — deferred by owner to final pre-release setup).
3. **Run Authenticated Cross-Tenant RLS Write Tests** in an isolated staging Supabase project with synthetic Clinic A / Clinic B users (High).

**Next-Stage Readiness:** COAX V1 is **ready for final staging deployment & pre-release configuration** once `0005_stage12_security_and_performance.sql` is applied and your Razorpay/Cron secrets are configured.
