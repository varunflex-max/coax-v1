# COAX V1 — STAGE 11 QA REMEDIATION & MAINTENANCE REPORT

**Report Date:** 2026-12-05  
**Baseline QA Report:** [QA_STAGE_11_REPORT.md](file:///C:/Users/sanuv/.gemini/antigravity/brain/954f271a-b0ec-4254-bf34-641cba3167c0/QA_STAGE_11_REPORT.md) (preserved unmodified)  
**Repository Branch:** `main` (uncommitted working tree; no commits yet)  
**Environment:** Local Next.js 15.5.29 + `.env.local` pointing to hosted Supabase (`https://grkvalsoutbhdjmxouwj.supabase.co`). `RAZORPAY_*` and `CRON_SECRET` are not configured in `.env.local`.

---

## 1. Executive Summary

Following project-owner approval of Change Requests `CR-001` through `CR-007`, all nine defects (`BUG-001` through `BUG-009`) have been remediated in the codebase and verified against automated typecheck, lint, unit/integration, production build, and Playwright E2E regression suites.

- **Fixed & Verified (Code + Automated Tests):** `BUG-001`, `BUG-002`, `BUG-003`, `BUG-006`, `BUG-007`, `BUG-009A`, `BUG-009B` (in-memory fallback verified; live DB window blocked on isolated DB).
- **Fixed in Code, Pending Live Environment Verification:**
  - `BUG-005`: Migration `supabase/migrations/0004_rls_and_security_hardening.sql` has been **applied by the project owner**. Read-only `anon` RLS checks confirmed `0` rows (`[]`) returned on `patients`, `clinical_visits`, `clinic_memberships`, `staff_registration_codes`, `clinic_activity_logs`, `webhook_events`, and `rate_limits`. Authenticated cross-tenant/privilege-escalation write tests were not executed against the hosted project to avoid mutating live data.
  - `BUG-004`: Razorpay USD checkout and mid-cycle tier-upgrade endpoints implemented; **requires `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` sandbox keys in `.env.local` for live sandbox testing**.
  - `BUG-008`: Brevo lifecycle email dispatch added to `updateClinicAppointmentStatus()`; **live email delivery not triggered during QA**.

---

## 2. Bug Investigation & Status Register

| Bug ID | Severity | Initial Status | Current Status | Owner Approval | Verification |
|---|---|---|---|---|---|
| **BUG-001** | Critical (P0) | Open | **Verified (Fixed)** | Approved (`CR-001`) | Playwright verifies unauthenticated `/admin` & `/platform-admin` redirect to `/onboarding/owner?next=...` |
| **BUG-005** | Critical (P0) | Open | **Applied (Anon RLS Verified)** | Approved (`CR-002`) | `0004_rls_and_security_hardening.sql` applied; `anon` RLS returns `[]` on all private tables; authenticated write tests skipped on hosted DB |
| **BUG-002** | High (P0) | Open | **Verified (Code + Build + 401 Auth)** | Approved (`CR-003`) | All 8 `/admin/*` pages & `/patient` wired to live APIs; new APIs return `401` unauthenticated |
| **BUG-003** | High (P0) | Open | **Verified (Code + Timezone Unit)** | Approved (`CR-004`) | `getClinicAvailableSlots()` queries DB schedules/leave/appointments; `book/page.tsx` submits slot `startsAt` |
| **BUG-006** | High (P1) | Open | **Verified (Fixed)** | Approved (`CR-005`) | `roles.ts` aligned with `0003_rls_and_security.sql`; verified in Vitest |
| **BUG-004** | High (P1) | Open | **Fixed (Pending Sandbox Keys)** | Approved (`CR-006`) | `createSubscriptionCheckout()` & `createMidCycleUpgradeCheckout()` implemented; live sandbox blocked on missing keys |
| **BUG-007** | Medium (P2) | Open | **Verified (Fixed)** | Low-risk | Playwright verifies `Page not found` on unknown clinic slug |
| **BUG-008** | Medium (P2) | Open | **Fixed (Code Verified)** | Low-risk | `updateClinicAppointmentStatus()` dispatches Brevo on `confirmed`/`cancelled`/`rescheduled` |
| **BUG-009A** | Medium (P2) | Open | **Verified (Fixed)** | Low-risk | Vitest verifies `sanitizeAuthRedirectPath()` blocks `//`, `/\`, and external URLs |
| **BUG-009B** | Medium (P2) | Open | **Verified (Fallback) / Pending Live DB** | Approved (`CR-007`) | `checkRateLimit()` backed by `public.rate_limits` with in-memory fallback |

---

## 3. Implemented Fixes & Modified Files

1. **`BUG-005` (`CR-002`) — `supabase/migrations/0004_rls_and_security_hardening.sql`:**
   - Split `clinic_memberships` write policy so `manager` cannot assign or escalate `'owner'`.
   - Added `guard_clinic_sensitive_columns()` trigger protecting `owner_user_id`, `subscription_id`, `deleted_at`, and `status`.
   - Restricted `leave_requests_dentist_insert` to `status = 'pending'`, `reviewed_by IS NULL`, and own `dentist_membership_id`.
   - Added `guard_patient_portal_update()` trigger blocking portal patients from modifying `clinic_id`, `portal_user_id`, `medical_conditions`, `allergies`, or `deleted_at`.
2. **`BUG-006` (`CR-005`) — `src/lib/auth/roles.ts`:**
   - Aligned `assistant`, `nurse`, and `hygienist` with `0003_rls_and_security.sql` (`clinical_notes:read` and `clinical_notes:write`).
3. **`BUG-001` (`CR-001`) — `src/server/authorization/page-context.ts`, `src/app/site/[slug]/admin/layout.tsx`, `src/components/layouts/AdminShell.tsx`, `src/app/(platform)/platform-admin/page.tsx`, `src/app/(platform)/platform-admin/PlatformAdminClient.tsx`:**
   - Enforced server-side Supabase Auth, clinic membership, and clinic `status === 'active'` checks in `admin/layout.tsx`.
   - Removed `RolePreviewContext` and `DEMO_*` fallbacks from `AdminShell.tsx` and `/platform-admin`.
   - Protected `/platform-admin` with `getOptionalUser()` + `requirePlatformAdmin()`.
4. **`BUG-003` (`CR-004`) — `src/modules/scheduling/service.ts`, `src/app/api/clinics/[clinicId]/slots/route.ts`, `src/app/site/[slug]/book/page.tsx`:**
   - Implemented DB-backed `getClinicAvailableSlots()` factoring clinic timezone, treatment duration, `dentist_schedules`, approved `schedule_change_requests`, and active `appointments`.
   - Wired `/site/[slug]/book` to fetch `/api/clinics/[clinicId]/slots` and submit the selected slot's exact UTC `startsAt` ISO timestamp.
5. **`BUG-002` (`CR-003`) — New APIs + Admin & Patient Pages:**
   - Added `/api/clinics/[clinicId]/dashboard`, `/appointments`, `/patients/[patientId]`, `/schedules`, `/portal`, plus `GET` on `/staff` and `/website`.
   - Wired all 8 `/site/[slug]/admin/*` pages and `/site/[slug]/patient/page.tsx` to live APIs and `useClinicAdminContext()`.
6. **`BUG-004` (`CR-006`) — `src/lib/razorpay/client.ts`, `src/modules/subscriptions/service.ts`, `src/app/api/onboarding/owner/route.ts`:**
   - Added `createRazorpayOrder()`, `createSubscriptionCheckout()`, and `createMidCycleUpgradeCheckout()`.
7. **`BUG-009B` (`CR-007`) — `src/server/rate-limit/limiter.ts`:**
   - Migrated `checkRateLimit()` to async PostgreSQL `public.rate_limits` with in-memory fallback for unit tests.

---

## 4. Regression & Testing Results

- `npm run typecheck`: **Passed** (`tsc --noEmit`, exit `0`)
- `npm run lint`: **Passed** (`eslint .`, exit `0`)
- `npm test`: **Passed** (`27 / 27` tests across `6` Vitest files, exit `0`)
- `npm run build`: **Passed** (`next build` compiled all routes, exit `0`)
- `npm run test:e2e`: **Passed** (`8 / 8` Playwright Chromium tests, exit `0`)

---

## 5. Outstanding Blockers & Release Readiness

- **Release Readiness Classification:** **Conditionally ready (Pending Authenticated RLS & Payment Sandbox Verification)** — all code-level P0/P1/P2 defects are resolved, `0004_rls_and_security_hardening.sql` is applied (with `anon` RLS verified returning `[]` across all private tables), and all automated suites pass, **but** production release must wait until:
  1. Authenticated cross-tenant & privilege-escalation RLS write tests (synthetic Manager, Dentist, Patient JWTs) are verified in an isolated staging Supabase project.
  2. `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, and `CRON_SECRET` are provisioned in `.env.local` / Cloudflare Workers and verified with Razorpay sandbox checkout *(deferred by project owner to final pre-release setup)*.
