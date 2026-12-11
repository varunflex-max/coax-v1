# Data Model: Offline Mode & Reconnect Sync

**Feature**: `001-offline-mode` | **Date**: 2026-12-11

## Client-Side IndexedDB Entities (`coax_offline_v1`)

### 1. `CachedScheduleSnapshot` (Object Store: `schedule_snapshots`)
- **Primary Key**: `key` (`${userId}:${clinicId}:${dateYmd}`)
- **Fields**:
  - `key: string`
  - `userId: string`
  - `clinicId: string`
  - `clinicSlug: string`
  - `dateYmd: string` (clinic timezone `YYYY-MM-DD`)
  - `appointments: Array<{ id: string; startAt: string; endAt: string; status: string; patientName: string; dentistName: string; treatmentName: string }>`
  - `lastSyncedAt: string` (ISO 8601)
  - `expiresAt: string` (ISO 8601, `lastSyncedAt + 24h`)
- **Validation & Lifecycle**:
  - Must match active authenticated `userId` and `clinicId`.
  - Discarded automatically if `Date.now() > Date.parse(expiresAt)`.
  - Purged immediately on sign-out (`FR-009`) or `401`/`403` clinic suspension/revocation (`FR-010`).

### 2. `PendingDraft` (Object Store: `pending_drafts`)
- **Primary Key**: `draftId` (UUIDv4, also used as server idempotency key)
- **Indexes**: `by_user_clinic` (`[userId, clinicId]`), `by_status` (`status`)
- **Fields**:
  - `draftId: string`
  - `userId: string`
  - `clinicId: string`
  - `entityType: "clinical_visit" | "patient_profile"`
  - `entityId: string` (existing record ID, or client temp ID for new clinical visit)
  - `payload: Record<string, unknown>` (validated against existing Zod schemas before queue & sync)
  - `baseUpdatedAt: string | null` (ISO 8601 timestamp read when form opened; `null` for new clinical visit)
  - `status: "pending" | "syncing" | "conflict" | "failed"`
  - `conflictServerRecord?: Record<string, unknown>`
  - `conflictServerUpdatedAt?: string`
  - `errorMessage?: string`
  - `createdAt: string` (ISO 8601)
  - `updatedAt: string` (ISO 8601)
- **State Transitions**:
  - `pending` → `syncing` (on reconnect / manual retry)
  - `syncing` → deleted from IndexedDB (on `200`/`201` success)
  - `syncing` → `conflict` (on `409 Conflict`; stores `conflictServerRecord` for user resolution)
  - `syncing` → `failed` (on `4xx` validation error or `5xx` after retry)
  - `conflict` → `syncing` (if user picks **Overwrite with Draft**, updating `baseUpdatedAt` to `conflictServerUpdatedAt`) or deleted (if user picks **Keep Server**).

### 3. `ConnectivitySyncState` (In-Memory React Context)
- `networkStatus: "online" | "offline"`
- `syncStatus: "idle" | "syncing" | "has_conflicts" | "error"`
- `pendingCount: number`
- `conflictCount: number`
- `lastSyncedAt: string | null`
