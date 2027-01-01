# COAX V1 — Development & Operations Guide

COAX V1 is a cloud-based, multi-tenant Dental Clinic Management SaaS built as a **Modular Monolith** on Next.js, React, TypeScript, Tailwind CSS, Supabase (PostgreSQL + Auth + Storage), Zod, Resend (transactional email), and Razorpay (USD subscription billing). It is hosted on **Cloudflare Workers** via the OpenNext adapter.

> **Authoritative Project Docs:**
> - [coax-v1.md](coax-v1.md) — Canonical project reference
> - [COAX-V1-PRD.md](COAX-V1-PRD.md) — Product Requirements Document
> - [COAX-V1-ARCHITECTURE.md](COAX-V1-ARCHITECTURE.md) — System Architecture & Technical Design
> - [COAX-V1-DATABASE.md](COAX-V1-DATABASE.md) — Database schema & RLS overview
> - [COAX-V1-API.md](COAX-V1-API.md) — API & External Integrations Reference
> - [COAX-V1-UI-UX.md](COAX-V1-UI-UX.md) — UI/UX Design & Developer Handoff
> - [docs/infrastructure/COAX_V1_OPERATIONS_RUNBOOK.md](docs/infrastructure/COAX_V1_OPERATIONS_RUNBOOK.md) — Deployment, cron, and provider operations

---

## 1. Prerequisites

- **Node.js:** v20+ (verified on v26.13.1)
- **Package Manager:** `npm` v11+ (verified on 11.20.0; `package-lock.json` is committed)
- **Editor & VCS:** Visual Studio Code, Git (`2.56+`), GitHub
- **Supabase:** Supabase account/project (and optionally Supabase CLI for local PostgreSQL/migrations in the Database Development stage)
- **Cloudflare:** Cloudflare account with Workers configured for deployment and Cron Triggers

## 2. Installation

```bash
npm install
```

Install Playwright Chromium if not already installed:

```bash
npx playwright install chromium
```

## 3. Supabase & Environment Configuration

Copy `.env.example` to `.env.local` for local development:

```bash
cp .env.example .env.local
```

Populate `.env.local` with your **development** Supabase project credentials (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`), `RESEND_*`, and `RAZORPAY_*` test keys.

- **Browser-safe (`NEXT_PUBLIC_*`):** App URL, root domain, Supabase URL, and Supabase anon key.
- **Server-only:** `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `RESEND_FROM_NAME`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `CRON_SECRET`, and `STEP_UP_SECRET`. The production readiness guard in `src/lib/env.ts` fails closed when any variable in `REQUIRED_PRODUCTION_ENV_VARS` is missing: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RESEND_API_KEY`, `CRON_SECRET`, and `STEP_UP_SECRET`. Never expose these in client components or commit `.env*.local`.

For local Cloudflare Worker preview, copy `.dev.vars.example` to `.dev.vars` (git-ignored) and add the runtime secrets the Worker needs. Production secrets are configured in Cloudflare Workers, not in version control.

### Environment Strategy (Development, Staging, Production)

| Environment | Purpose | Hosting & Database | Credential Rules |
|---|---|---|---|
| **Development** | Local coding, Vitest, Playwright | `localhost:3000` + `.env.local` + Dev Supabase project (or local Supabase CLI) | Test/sandbox keys only; never use real patient data |
| **Staging** | Pre-production QA | Cloudflare Workers staging environment + separate Staging Supabase project | Isolated staging secrets in Cloudflare; Razorpay test mode |
| **Production** | Live SaaS (`*.coax.com`) | Cloudflare Workers (`main`) + Production Supabase project (daily backups) | Restricted production secrets in Cloudflare only |

## 4. Project Folder Structure

```text
├── .env.example                 # Placeholder environment variables template
├── .dev.vars.example            # Local Worker preview variables template
├── worker.ts                    # Cloudflare Worker fetch + scheduled cron handler
├── wrangler.jsonc               # Workers config, assets, and hourly cron trigger
├── open-next.config.ts          # OpenNext adapter configuration
├── public/
│   ├── _headers                 # Cloudflare static asset headers
│   └── sw.js                    # Service-worker decommission stub (offline is out of scope)
├── supabase/
│   ├── migrations/              # SQL schema, RLS, storage policies
│   └── ops/                     # Operational SQL scripts
├── src/
│   ├── app/
│   │   ├── (platform)/          # Owner/manager onboarding, staff onboarding, /platform-admin
│   │   ├── site/[slug]/         # Clinic-scoped public site & /admin portal
│   │   ├── api/                 # Route handlers (clinic, onboarding, webhooks, cron, health)
│   │   ├── layout.tsx           # Root layout
│   │   ├── globals.css          # Tailwind CSS v4 entry
│   │   ├── loading.tsx          # Shared loading fallback
│   │   ├── error.tsx            # Shared error boundary
│   │   ├── not-found.tsx        # Shared 404 page
│   │   └── robots.ts            # Private-route disallow rules
│   ├── components/              # UI, layouts, billing, shared clinical alert banner
│   ├── lib/
│   │   ├── env.ts               # Zod-validated public/server env separation
│   │   ├── resend/              # Server-only Resend transactional email adapter
│   │   ├── razorpay/            # Server order client + browser checkout helper
│   │   ├── supabase/            # Browser client vs server/admin clients
│   │   ├── auth/                # 9-role definitions & RBAC permission helper
│   │   ├── validation/          # Shared Zod schemas
│   │   ├── appointments/        # Appointment status display helpers
│   │   ├── time/                # Clinic-local timezone conversion helpers
│   │   └── pagination.ts        # Shared list pagination envelope
│   ├── modules/                 # Domain services (clinics, patients, staff, scheduling, billing, etc.)
│   ├── server/                  # Auth/session, RBAC, errors, logging, rate limiting
│   └── middleware.ts            # Subdomain rewrite (<slug>.coax.com) + Supabase session refresh
└── tests/
    ├── unit/                    # Vitest unit tests
    ├── integration/             # Vitest integration tests
    └── e2e/                     # Playwright E2E tests
```

## 5. Development, Build & Test Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Start Next.js development server (`http://localhost:3000`) |
| `npm run build` | Build production Next.js bundle (`next build`) |
| `npm run start` | Start production Next.js server locally |
| `npm run preview` | Build and preview the Cloudflare Worker locally |
| `npm run deploy` | Build and deploy the Worker to Cloudflare |
| `npm run upload` | Build and upload a Worker version without deploying |
| `npm run lint` | Run ESLint (`eslint .`) |
| `npm run typecheck` | Run strict TypeScript check (`tsc --noEmit`) |
| `npm test` | Run Vitest unit & integration tests |
| `npm run test:watch` | Run Vitest in watch mode |
| `npm run test:e2e` | Run Playwright end-to-end tests |
| `npm run test:e2e:ui` | Open Playwright interactive UI runner |

### Cron Trigger

`wrangler.jsonc` configures an hourly Cloudflare Cron Trigger (`0 * * * *`). `worker.ts` invokes `/api/cron/appointment-reminders` internally with `Authorization: Bearer $CRON_SECRET`. No external scheduler is used.

## 6. Security & Git Conventions

- **Browser/Server Separation:** Never import `getServerEnv()`, `createSupabaseAdminClient()`, or `sendTransactionalEmail()` in client components.
- **Separate Onboarding Flows:** Owner/manager clinic registration (`/onboarding/owner`) and staff code-based joining (`/onboarding/staff`) are separate routes and must never be merged.
- **Tenant Isolation:** Every clinic query must enforce both `clinic_id` scoping and PostgreSQL Row Level Security (RLS).
- **Git Hygiene:** `.env`, `.env*.local`, `.dev.vars`, `.open-next/`, and `.wrangler/` are ignored via `.gitignore`. Never commit secrets or build artifacts.

## 7. Troubleshooting

- **`Missing NEXT_PUBLIC_SUPABASE_URL` at runtime:** Ensure `.env.local` exists (copied from `.env.example`) when invoking Supabase auth/DB routes.
- **Playwright browser missing:** Run `npx playwright install chromium` and re-run `npm run test:e2e`.
- **Port 3000 already in use:** Stop the existing dev server or run `npm run dev -- --port 3001`.
- **PowerShell script chaining:** Use `;` instead of `&&` on Windows PowerShell 5.1.
