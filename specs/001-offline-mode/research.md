# Technical Research: Offline Mode & Reconnect Sync

**Feature**: `001-offline-mode` | **Date**: 2026-12-11

## Decisions

### 1. App-Shell Caching via Lightweight Service Worker
- **Decision**: Register a lightweight, scope-limited Service Worker (`/sw.js`) for `/site/[slug]/admin` routes that caches static Next.js build assets (`/_next/static/*`) and the clinic admin shell fallback, while keeping all `/api/*` and Supabase Auth requests network-only (never serving stale API mutations).
- **Rationale**: Satisfies `SC-001` (refreshing `/site/[slug]/admin` while disconnected loads within 2 seconds) without turning the entire multi-tenant SaaS or public marketing sites into a complex offline PWA.
- **Alternatives considered**:
  - *Client-side IndexedDB only (no Service Worker)*: Rejected because a full browser refresh while offline fails with the browser's offline error page.
  - *Full Workbox / Serwist build pipeline*: Rejected to avoid heavy build-plugin coupling and keep the Next.js 15 modular monolith simple.

### 2. Local Persistence in IndexedDB Scoped by `userId` + `clinicId`
- **Decision**: Store `CachedScheduleSnapshot` and `PendingDraft` records in a dedicated browser IndexedDB database (`coax_offline_v1`), keyed by `${userId}:${clinicId}` with a 24-hour TTL and explicit purge on sign-out or `401`/`403` clinic revocation.
- **Rationale**: IndexedDB handles structured asynchronous storage without blocking the main UI thread (unlike `localStorage`), supports clean per-user/per-clinic partitioning on shared front-desk terminals (`FR-009`), and auto-expires stale clinical snapshots after 24h.
- **Alternatives considered**:
  - *`localStorage`*: Rejected due to synchronous I/O, 5MB limit, and lack of structured indexing.
  - *Web Crypto encrypted IndexedDB*: Rejected for V1 due to key-management complexity across page reloads; mitigated instead by 24h TTL + sign-out/revocation purge.

### 3. Optimistic Concurrency (`updated_at`) + Idempotent Draft Sync
- **Decision**: Include `baseUpdatedAt` and a client-generated `draftId` (idempotency key) when syncing pending drafts for clinical visit notes and patient profile updates. The server compares `baseUpdatedAt` against the current row's `updated_at`, returning `409 Conflict` with `{ serverRecord, serverUpdatedAt }` on mismatch.
- **Rationale**: Directly satisfies `FR-006` (idempotent sync on flapping connections) and `FR-007` (no silent overwrites; user chooses **Overwrite with Draft**, **Keep Server**, or **Copy Text**).
- **Alternatives considered**:
  - *Last-write-wins*: Rejected because silent overwrites violate `FR-007` and risk losing clinical/allergy updates.
  - *CRDTs / Operational Transform*: Rejected as over-engineered for single-clinic staff form drafts.
