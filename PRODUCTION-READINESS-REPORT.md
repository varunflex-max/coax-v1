# COAX V1 — Production Readiness Report

**Date:** 2026-12-20
**Scope:** Master-prompt Phases 1–10 audit and remediation of the existing codebase
(per `COAX-V1-PRD.md`, `COAX-V1-ARCHITECTURE.md`, `COAX-V1-DATABASE.md`, `COAX-V1-API.md`, `docs/ui-ux/`).

## 1. Project status — NOT yet production-ready (external blockers remain)

The application code is substantially complete and verified locally (see §4), but
production readiness is blocked by items that require live credentials/DB access,
listed in §7. No claim of production readiness is made until those are closed.

## 2. Architecture (verified by inspection)

- Next.js 15 (App Router) + React 19 + TypeScript + Tailwind CSS v4, modular monolith.
- Supabase (Postgres + Auth + Storage) with RLS on all 15 tenant tables
  (`supabase/migrations/0001–0009`); Brevo transactional email; Razorpay USD
  orders/webhooks (raw `fetch`, no SDK). Cloudflare Workers via OpenNext.
- Server-side RBAC: `requireClinicPermission` / `requirePlatformAdmin` /
  `requireAuthenticatedUser` enforced in routes/services, never client-only.
  Receptionists have no clinical-notes permission; platform admins have no
  patient/clinical access. Zod validation on all API bodies/params.

## 3. Changes made in this pass

Removed simulated-success / demo-data paths (master prompt §8: no mock data as
production functionality):

1. `src/app/(platform)/onboarding/staff/page.tsx` — deleted local demo-code
   verification (`COAX-DENT-84F2`/`COAX-ASST-19K7`) and the fake "joined"
   success; codes now only verify/redeem against the live API. Removed the
   demo-code hint and the hardcoded `brightsmile` slug fallback.
2. `src/app/site/[slug]/book/page.tsx` — when live clinic data failed to load,
   booking previously showed a success state without POSTing; it now shows an
   explicit error.
3. `src/app/(platform)/onboarding/owner/page.tsx` — removed `DEMO_CLINICS`
   initial/fallback/sign-out state; registered-clinic list starts empty and
   only fills from the authenticated API response.
4. Deleted `src/modules/fixtures.ts` (no remaining importers).
5. `tests/e2e/frontend.spec.ts` — staff test now asserts the former demo code
   is rejected (no free join); `domcontentloaded` wait to avoid cold-compile
   `load` timeouts.

## 4. Testing results (actually executed, 2026-12-20)

| Check | Result |
|---|---|
| `npm run typecheck` | ✅ pass (interim failures seen were concurrent unrelated WIP edits in the shared working tree; clean on re-run) |
| `npm run lint` | ✅ 0 errors, 2 pre-existing warnings (unused imports in `portal/route.ts`, `scheduling/service.ts` — not introduced here) |
| `npm test` (Vitest) | ✅ 70/70 tests, 14 files |
| `npm run build` | ✅ pass (all routes listed) |
| Playwright staff-onboarding test | ⚠️ failed locally: dev server unstable while the working tree is edited concurrently (HMR reloads cleared the form; cold-compile `load` timeouts). Equivalent behavior verified directly against the production build: `GET /api/onboarding/staff?code=COAX-DENT-84F2` → `404 NOT_FOUND` "invalid, expired, or already used" (2026-12-20). Re-run E2E on a clean tree/staging before release |
| Playwright booking/admin journeys | ❌ not passing locally: require a seeded live clinic (`brightsmile`) in Supabase; last recorded run 2026-12-19 failed with "Page not found" |

Not covered by automation: no coverage instrumentation configured; DB/RLS tests
assert migration contents statically, not live cross-tenant writes.

## 5. Security review

Verified in code: server-side auth/RBAC on every non-public API, HMAC-verified
Razorpay webhooks with idempotency + authoritative order re-fetch, timing-safe
cron secret, Postgres-backed rate limiting, security headers/CSP, service-role
client confined to server modules, no secrets in client code, no PHI in emails/logs.

## 6. Deployment status

Build-ready for Cloudflare Workers (`npm run deploy` = OpenNext build + deploy;
hourly cron trigger configured). **Not deployed** in this pass.

## 7. Outstanding issues / required actions (owner/operator)

1. **Apply migration `0005`** (audit-log immutability trigger + composite
   indexes) to the Supabase project, then run `EXPLAIN ANALYZE` checks.
   (`0007` webhook-cleanup cron also needs manual `pg_cron` scheduling — see
   `supabase/ops/`.)
2. **Live integration testing:** Razorpay test-mode keys + webhook secret and
   Brevo keys have never been exercised against live sandboxes; configure in
   Cloudflare secrets and run one real checkout + one real email.
3. **Seeded staging DB for E2E:** seed a `brightsmile` clinic + treatments so
   the Playwright booking/admin journeys can pass; run authenticated
   cross-tenant RLS write tests (Clinic A vs B) against staging.
4. **Backups:** no automated backup exists (CI workflow removed at owner
   request in an earlier stage). Enable Supabase Pro daily backups/PITR or
   scheduled `pg_dump` before onboarding real clinics, and test a restore.
5. **Monitoring not live-verified:** field Core Web Vitals, alert delivery,
   and Supabase metrics were "not tested" in the Stage-15 report.
6. **Working tree hygiene:** the repo has extensive uncommitted/concurrent
   WIP (including the 2 lint warnings above). Commit or stash deliberately
   before deploying; this pass preserved all pre-existing changes.

## 8. Known limitations (by design, PRD §11)

No patient billing, imaging, odontogram, e-prescribing, SMS/WhatsApp, native
apps, custom domains, or multi-currency — all out of V1 scope. Razorpay uses
one-time Orders rather than Subscription objects; renewals need webhook/manual
reconciliation (`supabase/ops/razorpay_reconciliation.sql`).
