# Tasks: Offline Mode & Reconnect Sync

**Input**: Design documents from `/specs/001-offline-mode/`  
**Prerequisites**: `plan.md` (required), `spec.md` (required), `research.md`, `data-model.md`, `contracts/offline-sync-api.md`, `quickstart.md`

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., `US1`, `US2`, `US3`)
- Include exact file paths in descriptions

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Create the offline client directory structure and lightweight Service Worker shell

- [X] T001 Create offline module directories under `src/lib/offline/` and `src/components/offline/`
- [X] T002 [P] Create lightweight Service Worker for `/site/` admin shell and `/_next/static/*` (network-only for `/api/*`) in `public/sw.js`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Core IndexedDB persistence, connectivity context, and status banner shared by all user stories

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T003 Implement IndexedDB wrapper (`coax_offline_v1`) with `schedule_snapshots` store (`CachedScheduleSnapshot.key`, `CachedScheduleSnapshot.dateYmd`, `CachedScheduleSnapshot.expiresAt` per `data-model.md`) and `pending_drafts` store (`PendingDraft.draftId`, `PendingDraft.entityType`, `PendingDraft.status` per `data-model.md`) in `src/lib/offline/db.ts`
- [X] T004 [P] Implement `OfflineProvider` React context managing `ConnectivitySyncState.networkStatus`, `ConnectivitySyncState.syncStatus` (per `data-model.md`) and Service Worker registration in `src/components/offline/OfflineProvider.tsx`
- [X] T005 [P] Implement `OfflineStatusBanner` displaying online/offline/syncing state, `lastSyncedAt`, and pending draft count in `src/components/offline/OfflineStatusBanner.tsx`
- [X] T006 Mount `OfflineProvider` and `OfflineStatusBanner` in `src/app/site/[slug]/admin/layout.tsx`

**Checkpoint**: Foundation ready — user story implementation can now begin

---

## Phase 3: User Story 1 - View Today's Clinic Schedule Offline (Priority: P1) 🎯 MVP

**Goal**: Allow authenticated clinic staff to view a cached read-only snapshot of today's schedule when offline, with clear feedback on online-only actions.

**Independent Test**: Load `/site/[slug]/admin/appointments` while online, switch browser to Offline, refresh the page, and verify today's schedule renders within 2s with an Offline banner and `lastSyncedAt` timestamp.

- [X] T007 [P] [US1] Ensure `GET /api/clinics/[clinicId]/dashboard` returns `serverTimestamp` and today's clinic-scoped appointments per `contracts/offline-sync-api.md` in `src/app/api/clinics/[clinicId]/dashboard/route.ts`
- [X] T008 [US1] Hydrate `CachedScheduleSnapshot` on online load and fall back to IndexedDB snapshot when offline (blocking live-only booking actions with an offline notice) in `src/app/site/[slug]/admin/appointments/page.tsx`
- [X] T009 [P] [US1] Add unit tests for `CachedScheduleSnapshot` persistence, `expiresAt` 24h TTL expiry, and `userId:clinicId` scoping in `tests/unit/offline-sync.test.ts`

**Checkpoint**: User Story 1 (MVP) is independently functional and testable

---

## Phase 4: User Story 2 - Preserve In-Progress Work as Local Drafts & Sync on Reconnect (Priority: P2)

**Goal**: Preserve unsaved clinical visit notes and patient profile updates as local drafts when offline, sync idempotently on reconnect, and surface `409 Conflict` resolution without silent overwrites.

**Independent Test**: Edit a patient profile or clinical visit note while offline, save as a local draft, reconnect, and verify automatic idempotent sync (and `409 Conflict` prompt when server `updated_at` changed).

- [X] T010 [P] [US2] Add optimistic `baseUpdatedAt` check (`409 Conflict`) and `draftId` idempotency handling to patient updates in `src/modules/patients/service.ts`
- [X] T011 [P] [US2] Add optimistic `baseUpdatedAt` check (`409 Conflict`) and `draftId` idempotency handling to clinical visit saves in `src/modules/clinical-records/service.ts`
- [X] T012 [P] [US2] Wire `draftId` and `baseUpdatedAt` request/response contracts (`200`/`201`/`409`/`401`/`403` per `contracts/offline-sync-api.md`) in `src/app/api/clinics/[clinicId]/patients/[patientId]/route.ts`
- [X] T013 [P] [US2] Wire `draftId` and `baseUpdatedAt` request/response contracts (`200`/`201`/`409`/`401`/`403` per `contracts/offline-sync-api.md`) in `src/app/api/clinics/[clinicId]/clinical-visits/route.ts`
- [X] T014 [US2] Implement `sync-manager` with debounced reconnect listener, idempotent replay of `PendingDraft` (`PendingDraft.status` transitions per `data-model.md`), and `409` capture in `src/lib/offline/sync-manager.ts`
- [X] T015 [US2] Implement `ConflictResolutionModal` (Overwrite with Draft / Keep Server / Copy Text) in `src/components/offline/ConflictResolutionModal.tsx`
- [X] T016 [US2] Integrate local draft saving on offline form submit and `ConflictResolutionModal` trigger in `src/app/site/[slug]/admin/patients/[id]/page.tsx`
- [X] T017 [P] [US2] Add unit tests for `sync-manager` idempotency, flapping-connection debounce, and `409` conflict state transitions in `tests/unit/offline-sync.test.ts`

**Checkpoint**: User Stories 1 and 2 both work independently

---

## Phase 5: User Story 3 - Protect Cached Clinic Data on Sign-Out or Revocation (Priority: P3)

**Goal**: Purge all locally cached snapshots and pending drafts on sign-out and clear unauthorized local data if the server rejects sync with `401`/`403`.

**Independent Test**: Cache schedule/draft data, sign out (or simulate `401`/`403` on reconnect), and verify `coax_offline_v1` contains zero records for that user/clinic.

- [X] T018 [US3] Hook explicit sign-out action in `OfflineProvider` to purge all `userId`-scoped snapshots and drafts from IndexedDB in `src/components/offline/OfflineProvider.tsx`
- [X] T019 [US3] Handle `401`/`403` sync responses in `sync-manager` by halting replay, clearing unauthorized clinic cache, and notifying the user in `src/lib/offline/sync-manager.ts`
- [X] T020 [P] [US3] Add unit tests for sign-out purge and `401`/`403` unauthorized cache cleanup in `tests/unit/offline-sync.test.ts`

**Checkpoint**: All three user stories are independently functional

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: End-to-end validation, regression checks, and documentation alignment

- [ ] T021 [P] Extend API integration tests for `draftId` idempotency and `409 Conflict` responses in `tests/integration/api-integrations.test.ts`
- [X] T022 Run `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build`, plus validate scenarios in `specs/001-offline-mode/quickstart.md`

---

## Dependencies & Execution Order

- **Setup (Phase 1)** → **Foundational (Phase 2)** → **US1 (Phase 3, MVP)** → **US2 (Phase 4)** → **US3 (Phase 5)** → **Polish (Phase 6)**.
- **Parallel Opportunities**: `T002` in Phase 1; `T004`/`T005` in Phase 2; `T007`/`T009` in US1; `T010`/`T011`/`T012`/`T013` in US2; `T021` in Phase 6.

## Implementation Strategy

- **MVP First**: Complete Phases 1–3 (`T001`–`T009`) to deliver read-only offline schedule viewing (`US1`), then add `US2` (local drafts + reconnect sync) and `US3` (sign-out/revocation purge).
