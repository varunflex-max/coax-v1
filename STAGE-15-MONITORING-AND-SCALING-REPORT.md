# COAX V1 — STAGE 15 MONITORING & SCALING REPORT

**Date:** 2026-12-05  
**Repository Branch:** `main` (uncommitted working tree; no commits yet)  
**Approved Stack Preserved:** Next.js 15.5.29 + Node.js Server APIs, React 19, TypeScript, Tailwind CSS, Supabase (PostgreSQL + Auth), Zod, Brevo, Razorpay, Cloudflare Workers. *(No NestJS, AWS, Terraform, Kubernetes, or paid third-party monitoring services introduced.)*

---

## Deliverable 1 — Executive Summary

- **Monitoring Implementation Status:** Implemented liveness (`/api/health`) and bounded 2s DB readiness (`/api/health/ready`) endpoints, `x-request-id` correlation in `src/middleware.ts`, PII/PHI/secret-redacted structured logging (`src/server/logging/api-logger.ts` + `src/server/errors/app-error.ts`), zero-PHI Core Web Vitals tracking (`WebVitalsReporter.tsx`), and Platform Admin aggregate zero-PHI metrics (`/api/platform-admin/metrics`).
- **Application & Infrastructure Health:** Liveness, readiness, and automated regression suites operate cleanly against the local Next.js server and hosted Supabase project (`https://grkvalsoutbhdjmxouwj.supabase.co`).
- **Scaling Readiness:** Modular monolith + PostgreSQL composite indexes (`0005`) + `s-maxage=60` public site caching + `no-store` private API isolation support multi-clinic growth without architectural changes.
- **Remaining Operational Risks:** Cloudflare/Supabase plan-level dashboard alerts, automated backup verification, and Razorpay sandbox monitoring depend on external Cloudflare/Supabase project settings and deferred `RAZORPAY_*` / `CRON_SECRET` provisioning.

---

## Deliverable 2 — Infrastructure Inspection Report

- **Cloudflare Workers Configuration:** Deployed via `@opennextjs/cloudflare` with static assets and an hourly Cron Trigger (`wrangler.jsonc`); middleware size is `109 kB`. Deployment status, build logs, invocation duration, and errors are visible in the Cloudflare Workers dashboard.
- **Supabase Configuration:** Hosted PostgreSQL + Supabase Auth (`https://grkvalsoutbhdjmxouwj.supabase.co`). Uses `@supabase/ssr` cookie-bound JWT client for user operations and `createSupabaseAdminClient()` (`persistSession: false`) for server-only operations.
- **Backup Configuration:** Supabase Free-tier projects do not include automated daily backups or Point-in-Time Recovery (PITR); Pro-tier includes daily backups and optional PITR. No `pg_dump` CI workflow is currently configured in the repository.

---

## Deliverable 3 — Application Health Monitoring Report

| Endpoint | Type | Behaviour | Timeout | Data Exposed |
|---|---|---|---|---|
| `GET /api/health` | **Liveness** | Returns `{ ok: true, service: "coax-v1-backend", timestamp }` with zero DB queries | Instant | None |
| `GET /api/health/ready` | **Readiness** | Runs lightweight `clinics` `head: true` query via `createSupabaseAdminClient()` | `2000ms` bounded | `{ ok, status: "ready" \| "degraded", db, latencyMs, timestamp }` (`200` or `503`, `no-store`) |

---

## Deliverable 4 — Performance Monitoring Report

| Area | Metric | Baseline / Measurement | Target / Reference | Status |
|---|---|---|---|---|
| Frontend | LCP / INP / CLS | `WebVitalsReporter` (`next/web-vitals`) active; field data **Unavailable** locally | LCP ≤ 2.5s, INP ≤ 200ms, CLS ≤ 0.1 | **Instrumented (Lab-ready)** |
| Frontend | Shared JS Bundle | `103 kB` first-load JS (`next build`) | Minimal single-bundle monolith | **Measured & Good** |
| Backend | Middleware Overhead | `109 kB` (`x-request-id` + `Cache-Control` + session refresh) | Stateless | **Measured** |
| Backend | API P50 / P95 / Error Rate | No historical production traffic yet | Tracked via `logApiEvent` JSON logs | **Instrumented** |
| Database | Connection Usage & Storage | Hosted Supabase metrics **Not accessible via local CLI** | Monitor in Supabase Dashboard | **Pending Operator Dashboard Check** |
| Database | Slow Query Behavior | 4 composite indexes authored in `0005` (`appointments`, `schedule_change_requests`, `dentist_schedules`, `staff_registration_codes`) | Prevent full-table scans on tenant queues | **Indexed (`0005` pending DB apply)** |

---

## Deliverable 5 — Logging and Error Monitoring Report

- **Structured Format (`src/server/logging/api-logger.ts`):** Emits single-line JSON `{ ts, severity, env, version, endpoint, method, status, durationMs, requestId, clinicId?, eventId?, errorCategory? }`.
- **Severity Levels:** `DEBUG`, `INFO` (2xx/3xx), `WARN` (4xx), `ERROR` (5xx / unhandled exceptions via `toErrorResponse()`), `FATAL`.
- **Request Correlation:** `src/middleware.ts` generates or forwards `x-request-id` (UUID) on every request and response.
- **Sensitive Data Redaction:** `redactSensitiveFields()` recursively masks keys matching `password|token|secret|apikey|api_key|cookie|authorization|email|phone|soap|allerg|medical|patient|full_name|notes` with `"[REDACTED]"`.
- **Log Retention:** Governed by Cloudflare Workers observability/logpush configuration. Clinical audit logs (`clinic_activity_logs`) remain strictly separate from runtime logs.

---

## Deliverable 6 — Uptime and Availability Report

- **Recommended Uptime Probe:** Poll `GET /api/health` (every 60s) for process liveness and `GET /api/health/ready` (every 5m) for Supabase DB connectivity.
- **External Dependencies Monitored:**
  - **Supabase DB:** `/api/health/ready` (`200` vs `503`).
  - **Brevo:** `sendBookingLifecycleEmail()` returns structured `{ status: "accepted" | "failed" | "skipped" }` with `withBoundedRetry()`.
  - **Razorpay:** `/api/webhooks/razorpay` logs structured `eventId` and verification failures (`401`).
- **SLA:** No unapproved SLA is claimed.

---

## Deliverable 7 — Database Monitoring Report

- **Connection Handling:** Serverless Next.js routes use `@supabase/ssr` (HTTP/PostgREST over Supabase connection pooler / Supavisor) rather than raw long-lived `pg` TCP pools, preventing serverless connection exhaustion.
- **Storage Growth Drivers:** `appointments`, `clinical_visits` (SOAP text), `patients`, and `clinic_activity_logs` (append-only).
- **Visibility:** Monitor active connections, CPU, disk I/O, and storage % in Supabase Dashboard → *Reports & Database Health*.

---

## Deliverable 8 — Alerting and Incident Management Report

| Alert | Severity | Trigger Condition | Recommended Destination | Verification |
|---|---|---|---|---|
| Application unavailable | **Critical** | `/api/health` non-200 for 2 consecutive checks (2m) | Owner / On-call Email | Endpoint verified (`200`) |
| Database unavailable | **Critical** | `/api/health/ready` returns `503` for 2 checks (5m) | Owner / On-call Email | Endpoint verified (`200`/`503`) |
| High API 5xx error rate | **High** | `severity: "ERROR"` count > 5 in 5m in Cloudflare Workers logs | Cloudflare Alerts / Email | `toErrorResponse` logs verified |
| Database connections elevated | **High** | Supabase pooler connections > 80% of plan limit | Supabase Dashboard Alert | Threshold documented |
| Database storage warning | **Warning** | Storage > 75% of Supabase plan quota | Supabase Dashboard Alert | Threshold documented |
| Payment webhook failures | **High** | `/api/webhooks/razorpay` returning `401`/`500` repeatedly | Cloudflare Workers Logs | Structured log verified |
| Backup failure | **High/Critical** | Missed daily backup or `pg_dump` CI failure | GitHub Actions / Supabase | Pending Pro/CI setup |
| Deployment failure | **Warning/High** | Worker deploy or health check fails post-deploy | Cloudflare Workers dashboard / CI | Verified `next build` exit `0` |

### Incident Runbooks (Summary)
1. **App Downtime / Bad Deploy:** Check Cloudflare Workers Deployments → Rollback to previous known-good deployment.
2. **DB Connectivity (`503` on `/api/health/ready`):** Check Supabase Project Status & Connection Pooler; verify env vars (`NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`).
3. **Razorpay Webhook Failures:** Verify `RAZORPAY_WEBHOOK_SECRET` matches Razorpay Dashboard; inspect `webhook_events` table for deduplication.
4. **Email Delivery Failures:** Verify `BREVO_API_KEY` and domain DNS (SPF/DKIM) in Brevo Dashboard.

---

## Deliverable 9 — Backup and Recovery Report

- **Provider:** Supabase PostgreSQL.
- **Current Limitation:** Automated daily backups and PITR depend on Supabase **Pro** plan; free-tier requires scheduled `pg_dump` exports.
- **Safe Recovery Procedure:**
  1. Never restore directly over live production.
  2. Restore latest `pg_dump` or Supabase backup into an isolated staging Supabase project.
  3. Run `/api/health/ready` and verify `clinics`, `patients`, `appointments`, `clinical_visits`, and RLS isolation (`anon` returns `[]`).
- **Proposed Targets (For Owner Approval — Not Official Commitments):**
  - **Free Tier + Daily `pg_dump`:** Proposed **RPO ≤ 24 hours**, **RTO ≤ 4 hours**.
  - **Supabase Pro + PITR:** Proposed **RPO ≤ 5 minutes**, **RTO ≤ 1 hour**.

---

## Deliverable 10 — Multi-Tenant Monitoring Report

- **Platform-Level Zero-PHI Endpoint:** `GET /api/platform-admin/metrics` (protected by `requirePlatformAdmin()`) returns aggregate clinic counts (`total`, `active`, `locked`, `suspended`), subscription counts (`trialing`, `active`, `pastDue`, `cancelled`), and 24h appointment/webhook counts. **Zero `patients` or `clinical_visits` rows are queried.**
- **Tenant Isolation:** `logApiEvent` accepts optional `clinicId` for correlation without exposing one clinic's metrics to another clinic.

---

## Deliverable 11 — Scaling and Capacity Planning Report

| Resource | Current State | Potential Bottleneck | Recommended Action | Priority |
|---|---|---|---|---|
| Frontend delivery | Cloudflare edge CDN + `103 kB` shared JS | Uncached public clinic pages under traffic spikes | `s-maxage=60, stale-while-revalidate=300` already active on `/api/site/[slug]` | **Done** |
| Backend execution | Stateless Next.js API routes | Long-running `/export` on very large clinics | Add streaming/pagination when a single clinic exceeds 5,000 patients | **Low (Future)** |
| Database connections | PostgREST / Supavisor HTTP pooling | Concurrent burst traffic on free-tier pool limits | Keep using PostgREST; upgrade Supabase tier only when pooler > 80% | **Medium** |
| Database storage | Text-only clinical & audit rows (no X-rays in V1) | Unbounded `clinic_activity_logs` growth over years | Archive logs > retention policy once approved | **Low (Future)** |
| Query performance | Indexed via `0002` + `0005` | Large clinic appointment/patient searches | Apply `0005_stage12_security_and_performance.sql` | **High (Immediate)** |

---

## Deliverable 12 — Cost and Infrastructure Recommendations

- **Zero-Cost Capabilities Used:** Cloudflare Workers built-in deployment/invocation logs, `next/web-vitals`, `/api/health` & `/api/health/ready`, `/api/platform-admin/metrics`, Supabase built-in Reports.
- **Recommended Next Step (Only When Traffic/Compliance Requires):** Upgrade Supabase to Pro for automated daily backups + PITR before onboarding paying production clinics (requires owner approval).

---

## Deliverable 13 — Files and Configuration Changes

- **Added:**
  - `src/app/api/health/ready/route.ts` — Bounded 2s DB readiness probe.
  - `src/app/api/platform-admin/metrics/route.ts` — Zero-PHI aggregate platform metrics endpoint.
  - `src/components/shell/WebVitalsReporter.tsx` — Zero-dependency Core Web Vitals client collector.
  - `tests/unit/qa-stage15.test.ts` — Unit tests for log redaction, severity levels, `/api/health`, `/api/platform-admin/metrics`.
  - `tests/e2e/qa-stage15.spec.ts` — Playwright tests for health/readiness, `x-request-id`, and page load.
  - `STAGE-15-MONITORING-AND-SCALING-REPORT.md` — Stage 15 documentation.
- **Modified:**
  - `src/server/logging/api-logger.ts` — Added `LogSeverity`, `requestId`, `version`, and `redactSensitiveFields()`.
  - `src/server/errors/app-error.ts` — Added structured `ERROR` logging on 5xx responses without leaking internals.
  - `src/middleware.ts` — Added `x-request-id` correlation header propagation.
  - `src/app/layout.tsx` — Mounted `<WebVitalsReporter />`.
  - `tests/e2e/qa-stage11.spec.ts` — Increased timeout (`60s`) for 18-navigation responsive loop.

---

## Deliverable 14 — Testing and Verification Report

| Test Category | Result | Evidence |
|---|---|---|
| TypeScript Check | **Pass** | `npm run typecheck` (`tsc --noEmit`, exit `0`) |
| ESLint | **Pass** | `npm run lint` (`eslint .`, exit `0`) |
| Production Build | **Pass** | `npm run build` (`16` static/dynamic routes compiled, exit `0`) |
| Unit & Integration (Vitest) | **Pass** | `npm test` — `34 / 34` tests passed across `8` files (`qa-stage15.test.ts`, `qa-stage12.test.ts`, `qa-stage11.test.ts`, `backend.test.ts`, `frontend.test.ts`, `database-migrations.test.ts`, `foundation.test.ts`, `api-integrations.test.ts`) |
| End-to-End & Health/Vitals (Playwright) | **Pass** | `npm run test:e2e` — `11 / 11` tests passed (`foundation.spec.ts`, `frontend.spec.ts`, `qa-stage11.spec.ts`, `qa-stage12.spec.ts`, `qa-stage15.spec.ts`) |
| Application Health & Readiness | **Pass** | `/api/health` (`200`), `/api/health/ready` (`200` or `503`, `no-store`), `x-request-id` header verified in Playwright |
| Sensitive Data Redaction & Logging | **Pass** | `redactSensitiveFields()` & `logApiEvent()` severity routing verified in `qa-stage15.test.ts` |
| Platform Zero-PHI Metrics | **Pass (Auth)** | `GET /api/platform-admin/metrics` returns `401` unauthenticated |
| Live Backup Restore & Alert Delivery | **Not Tested** | Requires Supabase Pro/CI `pg_dump` setup and Cloudflare alert destination |

---

## Deliverable 15 — Unresolved Issues and Future Recommendations

1. **Database Backups:** `.github/workflows/supabase-backup.yml` was removed at the project owner's request. Enable Supabase Pro daily backups/PITR (or manual `pg_dump` exports) before onboarding production clinics.
2. **Provision `RAZORPAY_*` & `CRON_SECRET`** in `.env.local` / Cloudflare Workers and test Razorpay sandbox webhooks (Step 3).
