# Implementation Plan: Offline Mode & Reconnect Sync

**Branch**: `001-offline-mode` | **Date**: 2026-12-11 | **Spec**: [spec.md](file:///c:/Users/sanuv/Desktop/New%20folder/specs/001-offline-mode/spec.md)

**Input**: Feature specification from `/specs/001-offline-mode/spec.md`

## Summary

Add clinic-continuity offline support to the `coax-v1` Next.js 15 clinic admin portal (`/site/[slug]/admin`):
1. A lightweight Service Worker (`/sw.js`) caches static assets and the admin app shell so refreshing while offline loads cleanly (`SC-001`).
2. Browser **IndexedDB** (`coax_offline_v1`), partitioned by `userId` + `clinicId` with a 24-hour TTL and explicit sign-out purge (`FR-009`), stores a read-only snapshot of today's schedule (`FR-002`) and pending drafts for clinical visit notes and patient profile updates (`FR-004`).
3. On reconnect, a sync manager replays pending drafts idempotently (`draftId`) against Next.js API routes with optimistic concurrency (`baseUpdatedAt` → `409 Conflict`), surfacing **Overwrite with Draft**, **Keep Server**, or **Copy Text** on conflicts (`FR-007`).

## Technical Context

**Language/Version**: TypeScript 5.8 (`tsc --noEmit`), ES2022 / Browser Web APIs  
**Primary Dependencies**: Next.js 15 (App Router), React 19, Zod, Supabase (`@supabase/ssr`, `@supabase/supabase-js`)  
**Storage**: Server: Supabase PostgreSQL + RLS; Client: Browser IndexedDB (`coax_offline_v1`) + Service Worker Cache Storage  
**Testing**: Vitest (`npm test`), Playwright (`npm run test:e2e`), ESLint (`npm run lint`)  
**Target Platform**: Modern desktop & mobile browsers (clinic front-desk & dentist devices)  
**Project Type**: Modular monolith web application (Next.js App Router)  
**Performance Goals**: Cached schedule render < 2s offline (`SC-001`); >= 95% non-conflicting drafts synced within 10s of reconnect (`SC-003`)  
**Constraints**: Strict clinic tenant isolation & RBAC (`FR-010`), zero silent overwrites (`FR-007`), zero cross-user data leakage on shared devices (`FR-009`), network-only `/api/*`  
**Scale/Scope**: Single-clinic daily schedule snapshot + active staff form drafts per browser session (24h TTL)

## Constitution Check

*Note*: `.specify/memory/constitution.md` currently holds the default template; governance gates are evaluated against `COAX-V1-PRD.md` and `COAX-V1-ARCHITECTURE.md` standards:
- **Modular Monolith**: Offline client utilities live cleanly under `src/lib/offline/` and `src/components/offline/`; server idempotency/conflict checks extend existing `src/modules/` and `src/app/api/clinics/[clinicId]/` handlers. **PASS**
- **Security & Tenant Isolation**: IndexedDB partitioned by `userId` + `clinicId`, purged on sign-out, 24h TTL, and server re-validates auth/RBAC/suspension on every sync. **PASS**
- **Testability**: Pure IndexedDB/sync logic and API `409`/idempotency handlers are unit-testable in Vitest. **PASS**

## Project Structure

### Documentation (this feature)

```text
specs/001-offline-mode/
├── plan.md              # This file
├── research.md          # Phase 0 technical decisions
├── data-model.md        # Phase 1 IndexedDB & sync state model
├── quickstart.md        # Phase 1 validation guide
├── contracts/
│   └── offline-sync-api.md
└── checklists/
    └── requirements.md
```

### Source Code (repository root)

```text
public/
└── sw.js                                      # Lightweight Service Worker (app-shell + static cache, network-only /api)

src/
├── lib/
│   └── offline/
│       ├── db.ts                              # IndexedDB wrapper (coax_offline_v1), userId:clinicId scoping, 24h TTL, purge
│       └── sync-manager.ts                    # Connectivity listener, debounced idempotent draft replay, 409 handling
├── components/
│   └── offline/
│       ├── OfflineProvider.tsx                # React context (online/offline/syncing state, SW registration, sign-out purge)
│       ├── OfflineStatusBanner.tsx            # Persistent status bar + pending drafts count + lastSyncedAt
│       └── ConflictResolutionModal.tsx        # Overwrite with Draft / Keep Server / Copy Text UI
├── app/
│   ├── api/clinics/[clinicId]/
│   │   ├── patients/[patientId]/route.ts      # Add draftId idempotency + baseUpdatedAt 409 conflict check
│   │   └── clinical-visits/route.ts           # Add draftId idempotency + baseUpdatedAt 409 conflict check
│   └── site/[slug]/admin/
│       ├── layout.tsx                         # Mount OfflineProvider + OfflineStatusBanner
│       ├── appointments/page.tsx              # Hydrate/fallback CachedScheduleSnapshot
│       └── patients/[id]/page.tsx             # Save local draft when offline + surface conflict resolution
└── modules/
    ├── patients/service.ts                    # Optimistic updated_at check + idempotency support
    └── clinical-records/service.ts            # Optimistic updated_at check + idempotency support

tests/
├── unit/
│   └── offline-sync.test.ts                   # IndexedDB/TTL/purge, sync-manager idempotency & 409 conflict tests
└── integration/
    └── api-integrations.test.ts               # Extend with 409 conflict & idempotent draftId checks
```

**Structure Decision**: Integrate directly into the existing Next.js 15 modular monolith (`src/lib/offline/`, `src/components/offline/`, `src/modules/`, `src/app/api/clinics/[clinicId]/`, `public/sw.js`) and `tests/`.

## Complexity Tracking

No constitution violations; no extra projects or external sync services introduced.
