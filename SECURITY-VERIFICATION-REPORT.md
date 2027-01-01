# COAX V1 — Security Verification Report

**Date:** 2026-12-27
**Scope:** Defensive security audit of the COAX V1 Next.js 15 / Supabase / Cloudflare Workers codebase (authn/authz, access control, RLS, tenant isolation, API security, injection/XSS/CSRF, sessions, uploads/storage, secrets, webhooks, error disclosure, rate limiting, patient-data privacy, billing authorization).
**Constraints followed:** static review + local unit tests only; no production or live patient data accessed; no migrations/RLS/auth architecture changed; no dependencies added; `.env.local` never read or printed.

---

## 1. Fixes Implemented (Low-Risk, Confirmed Defects)

### 1.1 Cross-tenant clinic reference accepted on legal acceptance (Low)
- **Affected files:** `src/app/api/legal/accept/route.ts`, `src/modules/legal/service.ts`; table `public.legal_acceptances`.
- **Root cause:** The endpoint authenticated the caller but trusted an arbitrary `clinicId` from the request body and wrote it through `createSupabaseAdminClient()` (service role, bypassing RLS). Only `context === "cookie_banner"` was blocked.
- **Impact:** Any authenticated user could attach their own legal acceptance records to a clinic they do not belong to, poisoning compliance/audit data associated with another tenant. No cross-tenant read or write of another user's data was possible; the row remains scoped to the caller's `user_id`.
- **Fix:** Added `assertLegalAcceptanceClinicMembership()` in `src/modules/legal/service.ts`, called from the route before the service-role write. It queries `clinic_memberships` with the user-scoped Supabase client (RLS applies) requiring `clinic_id = ?`, `user_id = caller`, `status = 'active'`. Missing membership returns `403 FORBIDDEN`; lookup errors fail closed with `500 INTERNAL_ERROR`.
- **Regression tests:** `tests/unit/security-audit-fixes.test.ts` — verifies query filters/table, rejection when no active membership, fail-closed on error.

### 1.2 Unvalidated `x-request-id` header reflected in response (Low)
- **Affected file:** `src/middleware.ts`.
- **Root cause:** Any client-supplied `x-request-id` value was copied verbatim to the response header (and through rewrites/refreshes) without length or character validation.
- **Impact:** Log-correlation spoofing and unbounded/unsafe header reflection; low direct exploitability because runtimes reject header control characters, but a defense-in-depth gap.
- **Fix:** Added exported `resolveRequestId()`: accepts only `^[A-Za-z0-9._:-]{1,64}$` after trimming; otherwise generates `crypto.randomUUID()`. Middleware now uses it.
- **Regression tests:** `tests/unit/security-audit-fixes.test.ts` — accepts safe ids, rejects/randomizes empty, CRLF-injected, spaced, and over-64-character values.

---

## 2. Findings Documented — Not Changed (Require Product/Security Approval)

### 2.1 CSP allows `'unsafe-inline'` scripts/styles (Medium, residual risk)
- **File:** `next.config.ts` (`Content-Security-Policy`).
- **Evidence:** `script-src 'self' 'unsafe-inline' ...` and `style-src 'self' 'unsafe-inline' ...`. Other headers are present (`nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, HSTS, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`), and `'unsafe-eval'` is excluded in production.
- **Why not fixed:** Replacing `'unsafe-inline'` requires a nonce/hash CSP wired through middleware and Next.js scripts, plus Razorpay Checkout and Cloudflare/OpenNext verification. High regression risk; requires approval.
- **Verification of XSS sinks:** No `dangerouslySetInnerHTML`, `innerHTML`, `eval(`, `new Function`, `document.write`, or `srcdoc` found in `src/` or `worker.ts`. User-controlled website URLs are restricted to `http(s)` (`website/service.ts`), and transactional email HTML is escaped (`notifications/service.ts`). React auto-escaping is the primary XSS defense.
- **Recommendation:** Migrate to nonce-based `script-src` and remove `style-src 'unsafe-inline'` (or document required inline styles) in a dedicated, tested change.

### 2.2 Client roles can insert directly into `clinic_activity_logs` (Low/Medium, RLS change needs approval)
- **Affected policy:** `activity_logs_staff_insert` in `supabase/migrations/0003_rls_and_security.sql`.
- **Evidence:** RLS permits any active clinic member to `INSERT` audit rows via PostgREST with their own JWT. Updates/deletes are blocked by policies and the append-only trigger in `0005_stage12_security_and_performance.sql` (`trg_prevent_audit_log_update` / `trg_prevent_audit_log_delete`) and privilege revokes.
- **Impact:** A clinic member could forge/plant misleading audit entries (`action`, `summary`) via direct Supabase REST calls, undermining audit integrity (not tenant read/write leakage).
- **Why not fixed:** Fix requires a migration revoking `INSERT` from `authenticated` and moving all server writes to a validated service-role path/RPC. Database/RLS changes require approval.

### 2.3 Client-IP fallback trusts proxy headers outside Cloudflare edge (Low)
- **File:** `src/server/http/request.ts` (`getClientIp`).
- **Evidence:** Prefers `cf-connecting-ip`, then `x-real-ip`, then the right-most `x-forwarded-for` entry.
- **Impact:** On Cloudflare Workers production, `cf-connecting-ip` is edge-controlled. If the origin/preview is reachable directly (non-Cloudflare path), rate-limit IP keys are spoofable.
- **Recommendation:** Keep the Worker/origin only reachable via Cloudflare, or introduce explicit trusted-proxy configuration before changing the fallback. Verified tests assert current behavior.

### 2.4 Rate limiter degrades to per-isolate memory if durable RPC fails (Low/Medium resilience)
- **File:** `src/server/rate-limit/limiter.ts`.
- **Evidence:** Uses atomic `public.check_rate_limit` RPC (restricted to `service_role` by migration `0010`); on RPC error/missing service credentials it falls back to an in-memory map local to the isolate. Logs a sanitized warning without the key.
- **Impact:** During a Supabase RPC outage, limits are only per-isolate, weakening brute-force/abuse protection cluster-wide.
- **Recommendation:** Decide whether auth/checkout endpoints should fail closed on limiter RPC failure; requires availability trade-off decision.

### 2.5 Leave-request `reason` visible to receptionists/dentists (Low, privacy/HR)
- **Files:** `src/app/api/clinics/[clinicId]/schedules/route.ts` (GET requires `dashboard:read`), RLS `leave_requests_read` in `0003`.
- **Evidence:** RLS intentionally allows `owner`, `manager`, `receptionist`, `dentist` to read schedule-change requests, including `reason`. Assistants/nurses/hygienists cannot read leave rows (RLS denies) but can read `dentist_schedules`.
- **Impact:** HR-style free-text leave reasons are visible to front-desk staff. This appears intentional for scheduling coverage, so not changed.
- **Recommendation:** If reasons are sensitive, omit/redact `reason` for non-managers in service/API output or adjust the RLS policy (requires approval).

### 2.6 Public booking links existing patient records by unverified email (Low, accepted-model risk)
- **File:** `src/modules/appointments/service.ts` (`createPublicClinicBooking`).
- **Evidence:** Public booker supplies name/email/phone; the service finds or creates a clinic-scoped patient row by normalized email and creates an appointment. Patient portal email-based access requires a confirmed Supabase email (`portal/route.ts`), and explicit `portal_user_id` works independently.
- **Impact:** Someone knowing a patient's email can add appointment requests under that patient's record (record pollution/spam), though no patient data is returned to the booker.
- **Recommendation:** If abuse becomes a concern, add email confirmation for bookings linked to existing patient records, or flag such bookings for staff verification.

### 2.7 Migration folder duplication (Hygiene/Risk)
- **Evidence:** Root `migrations/*.sql` files are byte-identical to `supabase/migrations/*.sql` (`0001`–`0013`, verified by hash comparison). A nested `supabase/migrations/migrations/` directory also exists and contains another full copy of `0001`–`0013` plus `.gitkeep`.
- **Risk:** Ambiguous migration source can lead to deploying an outdated set; step folders can confuse migration tooling. Not deleted (destructive; approval required). Verify the canonical path applied by deployment tooling and remove duplicates with approval.

---

## 3. Verified Security Controls (Static Evidence)

- **Auth/session:** Server-side `supabase.auth.getUser()` only (`session.ts`); client-supplied user IDs never trusted. `requireVerifiedUser` gates clinic onboarding, trials/billing, staff joining, MFA/step-up. Auth callback redirects pass through `sanitizeAuthRedirectPath` (blocks external, `//`, `/\`, `javascript:`).
- **RBAC/tenant isolation:** `requireClinicPermission` checks clinic status, subscription lock (except `subscription:manage`), active membership, and role permission. Receptionists lack `clinical_notes:read`; `clinical_visits` RLS excludes receptionists. Platform admin service queries clinics/subscriptions/metrics only — no patient/clinical tables.
- **RLS migrations:** RLS enabled on all tables (`0003`, `0010`, `0013`); manager cannot assign/escalate `owner` role (`0004`); subscriptions owner SELECT-only (`0006`); `profiles.is_platform_admin` column update revoked and guarded (`0011`); anon clinic reads restricted to public columns (`0011`); provider append-only triggers/revokes for audit/legal/security tables (`0005`, `0010`, `0011`); SECURITY DEFINER helpers have pinned `search_path`; RPC execute grants restricted to `service_role` (`0010`).
- **CSRF:** Every mutating `/api` route invokes `assertSameOrigin` except the Razorpay webhook (authenticated by HMAC signature, not cookies). Origin/Host comparison and `Sec-Fetch-Site: cross-site` rejection tested in unit tests.
- **Webhook/billing:** Razorpay signature verification is timing-safe and fails closed; server re-fetches the order and validates currency `USD`, paid status, ownership, expected amount, pending-upgrade tier matching, and idempotent atomic redemption via unique `webhook_events` id; payments/entitlements activated server-side only.
- **Cron:** Bearer `CRON_SECRET` compared timing-safely and fails closed if unset (`worker.ts`, cron route).
- **Export:** Owner check + 30-day post-expiry/cancellation window + fresh step-up/AAL2 + `no-store`.
- **Storage policies (`0008`):** `clinic-assets` public bucket allows only JPEG/PNG/WebP/GIF (SVG excluded), 5 MB limit, owner/manager write scoped to clinic folder; `patient-documents` private bucket, 10 MB, staff/patient upload and staff read scoped to clinic (and patient) folder, corrected role-check precedence inside `EXISTS`.
- **Error/logging:** `toErrorResponse` returns generic `INTERNAL_ERROR` for unknown errors; API logger redacts sensitive keys and logs categories/codes, not secrets/clinical bodies; audit log helper documents no secrets/clinical note bodies.
- **Input handling:** Zod validation on inputs, UUID/date/slug schemas, patient search strips PostgREST filter metacharacters; clinic website URLs restricted to `http(s)`.
- **Secrets/config:** `.env.local` is not git-tracked; `.env.example` contains placeholders only; `.dev.vars.example` has no secrets; `wrangler.jsonc` contains no plaintext secrets; `.githooks/pre-commit` blocks env/secret files and live-key patterns. A focused scan of application paths (`src`, `worker.ts`, `tests`, `supabase`, `migrations`, config/examples) for live Razorpay/Resend key patterns, private keys, and JWT service-role assignments returned **no matches**. The untracked `skills/` archive contains vendor test fixtures that match generic secret regexes (e.g., sample private keys); these are third-party archive files, not application code, and should be kept out of deployment artifacts (already recommended for cleanup/gitignore).
- **Dependencies:** `npm audit` reports 0 vulnerabilities (info/low/moderate/high/critical all 0).

---

## 4. Verification Results (Actual Tool Output)

| Check | Result |
|---|---|
| `npm run typecheck` | Pass (no output errors) |
| `npm run lint` | Pass (0 errors/warnings) |
| `npm test` | **109/109 tests passed across 18 files** (baseline before changes: 104/104 across 17; 5 new regression tests added) |
| `npm run build` | Pass (Next.js production build complete; middleware 120 kB) |
| `npm audit --json` | 0 vulnerabilities total |

---

## 5. Limitations / Pending External Verification

- Live cross-tenant RLS execution tests and Razorpay sandbox end-to-end tests were **not** run (no isolated staging DB/sandbox credentials; production/live systems untouched). RLS verification is static against migration SQL.
- Application of migrations through `0013` on the live Supabase project must be confirmed by the operator; static review assumes all migrations are applied in order.
- No real credentials were read or exposed; `.env.local` contents were not inspected.

---

---

## 6. Follow-Up Remediation Round (2026-12-27, after owner approval to fix remaining items)

The remaining code/migration items from Section 2 were addressed except where noted. Items in this section supersede Sections 2.1-2.5 and 2.7.

### 6.1 Direct client audit-log writes revoked (was 2.2)
- **Migration:** `supabase/migrations/0014_audit_log_and_retention_hardening.sql` drops `activity_logs_staff_insert` and revokes `INSERT, UPDATE, DELETE` on `public.clinic_activity_logs` from `anon, authenticated` (authenticated SELECT retained).
- **Application:** `recordClinicAuditEvent()` in `src/server/logging/audit.ts` now always writes with `createSupabaseAdminClient()`; all call sites were updated to the new single-argument signature. Final app code no longer passes a user-scoped client for audit writes.
- **Duplicate migration trees removed:** byte-identical untracked copies `migrations/` and `supabase/migrations/migrations/` were deleted; `supabase/migrations/` is the single canonical migration path. At the time of this round it held 14 SQL files (`0001`-`0014`); it now holds 17 SQL files (`0001`-`0017`), with duplicates confirmed absent on 2026-12-28.

### 6.2 Rate limiter fails closed when durable RPC is unavailable (was 2.4)
- `src/server/rate-limit/limiter.ts` now throws `INTERNAL_ERROR` on `check_rate_limit` RPC error, malformed RPC response, or unexpected exception whenever Supabase env vars are configured. In-memory buckets remain only for local/test environments without Supabase configuration.

### 6.3 Client IP resolution hardened outside Cloudflare edge (was 2.3)
- `src/server/http/request.ts` adds `resolveClientIp()`; only `cf-connecting-ip` is trusted in production. `x-real-ip` / right-most `x-forwarded-for` fallback is limited to non-production or explicit `TRUST_PROXY_HEADERS=true`. `getClientIp()` delegates to it.

### 6.4 Leave-request reasons redacted (was 2.5)
- New `src/server/authorization/schedule-privacy.ts` and `GET /api/clinics/[clinicId]/schedules` filter/redact `schedule_change_requests`: owners/managers see all requests and reasons; other schedule managers (receptionists) see all requests but other members' `reason` is `null`; non-schedulers (e.g. dentists) see only their own requests and their own reason. No RLS migration was required.

### 6.5 CSP script-src nonce migration (partially supersedes 2.1)
- `next.config.ts` no longer emits a static CSP. `src/middleware.ts` generates a fresh 128-bit nonce per request and emits `Content-Security-Policy` on normal and rewritten responses, forwarding `x-nonce`/CSP request headers for Next.js script nonce injection.
- Script policy is now `'self' 'nonce-...' 'strict-dynamic'` with Razorpay script hosts; **`'unsafe-inline'` is removed from `script-src`**. `'unsafe-eval'` remains dev-only. `style-src` retains `'unsafe-inline'` because React inline style attributes cannot be nonced; removing it would require a separate style refactor.
- `src/app/layout.tsx` sets `export const dynamic = "force-dynamic"` so Next.js attaches the per-request nonce to all page scripts instead of serving prerendered HTML without nonces.
- **Verification:** `typecheck`, `lint`, unit policy test, and production `next build` pass. Runtime spot-check against the local production server confirmed matching nonce attributes on page scripts for `/` (34), `/legal/terms` (20), `/onboarding/owner` (21), `/reset-password` (18), and `/platform-admin` (13). Full browser/Razorpay Checkout nonce behavior still requires staging browser E2E.

### 6.6 Payment redemption replay defense in depth (new)
- Migration 0014 recreates `cleanup_webhook_events()` to exclude `id LIKE 'payment:%'` from the 90-day TTL delete and re-revokes/grant execute to `service_role` only.
- `claimPaymentRedemption()` in `src/modules/subscriptions/service.ts` also checks `public.payments` for an existing `razorpay_payment_id` before claiming the `webhook_events` marker, protecting against legacy markers deleted before 0014.

### 6.7 Repo hygiene
- Added `/skills/` to `.gitignore` so the untracked local skill archive is not accidentally committed into the app repo.

### 6.8 Remaining (not code-fixable / accepted or external)
- **Public booking email linkage (2.6):** unchanged login-free booking model; needs product decision for email confirmation flow before linking existing patients.
- **`style-src 'unsafe-inline'`:** remains for React inline styles; separate style refactor needed.
- **Staging verification:** migrations through `0018` are applied on live Supabase and seeded RLS + authenticated Playwright E2E checks passed; `0019` Storage RLS hardening remains unapplied and live Storage RLS probing failed (see Section 7). Razorpay sandbox/browser E2E remains blocked by configured live key 401; Resend delivery verified only via `onboarding@resend.dev`.
- **Audit doc findings:** `docs/COAX-V1-COMPLETE-PROJECT-AUDIT.md` lists additional higher-risk findings (AAL2 enforcement, billing/webhook redesign, DST math, RLS status filters, composite FKs, CI, docs drift) that were not part of this report's approved low-risk scope. Most were addressed in later remediation rounds — see Section 7 and the addendum in that audit document.

### 6.9 Verification After Follow-Up Changes (actual tool output)
| Check | Result |
|---|---|
| `npm run typecheck` | Pass |
| `npm run lint` | Pass |
| `npm test` | **124/124 tests passed across 19 files** |
| `npm run build` | Pass (Next.js production build complete) |
| Local production runtime CSP spot-check | Matching nonce on all tested page scripts (`/`, `/legal/terms`, `/onboarding/owner`, `/reset-password`, `/platform-admin`) |

---

## 7. Current Remediation Status Addendum (2026-12-28)

- **Migration tree:** `supabase/migrations/` contains `0001`–`0019` (19 SQL files plus `.gitkeep`): `0014_audit_log_and_retention_hardening`, `0015_audit_security_and_billing_hardening`, `0016_atomic_billing_fulfillment` (atomic service-role billing RPCs with rollback on failure), `0017_restore_locked_clinic_owner_access` (restores owner-only access to locked/suspended clinic data after `0015` tightened `auth_has_clinic_role`), `0018_revoke_rls_auto_enable_exec` (revokes client EXECUTE on `public.rls_auto_enable()`, matching live), and `0019_harden_patient_document_storage_policies` (recreates `patient-documents` Storage RLS via `auth_has_clinic_role`; excludes receptionist from clinical documents, allows dentist delete, and enforces active-clinic/owner status semantics). Duplicate folders `migrations/` and `supabase/migrations/migrations/` are confirmed absent. Live migration `0018` was the `rls_auto_enable` revoke, so storage hardening was renumbered to `0019`.
- **Additional code remediation completed (static/unit verification unless noted):** fail-closed auth guards; DST time conversion; reminder cron pagination; CSRF/IP hardening; query error surfacing; atomic billing RPCs (`0016`); owner locked-clinic RLS fix (`0017`); Storage RLS hardening (`0019`); public booking phone-match + hashed per-email rate limit; production env readiness guard in `src/lib/env.ts` (`REQUIRED_PRODUCTION_ENV_VARS`); WCAG AA contrast tokens and stable dialog focus; mobile drawer focus trap/44px targets; removal of fake onboarding staging; login default post-auth redirect to clinic admin; patient soft-delete update guard and onboarding pending-upgrade cancel. CI runs typecheck/lint/test/build.
- **CI:** `.github/workflows/ci.yml` runs `npm ci`, typecheck, lint, unit tests, and production build on pull requests, pushes to `main`, and manual dispatch.
- **Email:** application transactional email uses Resend (`src/lib/resend/client.ts`; `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `RESEND_FROM_NAME`); active docs aligned.
- **Live verification completed (2026-12-28):** Supabase migrations through `0018` applied; seeded PostgREST RLS checks passed (owner A tenant isolation, owner B cannot read clinic A, receptionist reads patients but 0 clinical visits and 403 on direct clinical-visits API, owner A reads own clinical visit, direct audit-log insert denied 403); authenticated Playwright E2E passed on the local production build (owner A login/dashboard/patients/allergy banner/SOAP visit; owner B cross-tenant route returns 404 and own patient visible; receptionist no Clinical Visits tab and direct API 403); Resend test returned 200 only with sender `onboarding@resend.dev`; live `/api/health/ready` returned 200; CSP nonce browser check passed earlier with 0 violations.
- **Still pending / not claimed as passed:** Razorpay sandbox verification blocked (configured `RAZORPAY_KEY_ID` is `rzp_live_` and API returned 401; no order or charge attempted). Configured `RESEND_FROM_EMAIL` domain is unverified. Live Storage RLS probe failed: owner uploads to `patient-documents` and `clinic-assets` were denied 403, owner list/download returned empty/404, receptionist delete denied; migration `0019` is unapplied and live storage policies require DB-level inspection/application. Seeded staging cleanup is partially blocked by append-only `clinic_activity_logs` and FK restrictions: 2 E2E clinics, 2 subscriptions, 3 auth users/profiles, and 5 audit-log rows remain; service-role cleanup removed patients, clinical visits, memberships, and temp storage objects. Cloudflare `--test-scheduled` cron verification remains pending.
