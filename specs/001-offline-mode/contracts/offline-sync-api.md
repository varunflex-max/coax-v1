# Interface Contracts: Offline Mode & Reconnect Sync

**Feature**: `001-offline-mode` | **Date**: 2026-12-11

## 1. Schedule Snapshot Hydration
- **Endpoint**: `GET /api/clinics/[clinicId]/dashboard` (existing route, extended or consumed by admin schedule view)
- **Auth**: Supabase Auth HTTP-only cookie + clinic membership RBAC + non-suspended clinic check.
- **Response (`200 OK`)**: Includes `serverTimestamp` (ISO 8601) and today's clinic-scoped appointments so the client updates `CachedScheduleSnapshot` in IndexedDB.

## 2. Idempotent Draft Sync with Optimistic Concurrency

### Patient Profile Update
- **Endpoint**: `PATCH /api/clinics/[clinicId]/patients/[patientId]`
- **Request Body** (JSON, validated via Zod):
  ```json
  {
    "draftId": "uuid-v4",
    "baseUpdatedAt": "2026-12-11T08:00:00.000Z",
    "fullName": "...",
    "phone": "...",
    "medicalConditions": "...",
    "allergies": "..."
  }
  ```
- **Responses**:
  - `200 OK`: `{ "patient": { ... }, "updatedAt": "..." }` (also returned idempotently if `draftId` was already applied).
  - `409 Conflict`: `{ "error": "CONFLICT", "serverUpdatedAt": "...", "serverRecord": { ... } }` when `baseUpdatedAt` does not match current `patients.updated_at`.
  - `401 Unauthorized` / `403 Forbidden`: Session expired, staff role revoked, or clinic suspended (`FR-010`). Client stops sync and clears unauthorized cache.

### Clinical Visit Note Save / Update
- **Endpoint**: `POST /api/clinics/[clinicId]/clinical-visits` (create) or `PATCH /api/clinics/[clinicId]/clinical-visits` (update)
- **Request Body** (JSON, validated via Zod):
  - Includes `draftId` (idempotency key) and `baseUpdatedAt` (for updates).
- **Responses**:
  - `200 OK` / `201 Created`: `{ "visit": { ... }, "updatedAt": "..." }`
  - `409 Conflict`: `{ "error": "CONFLICT", "serverUpdatedAt": "...", "serverRecord": { ... } }`
  - `401 Unauthorized` / `403 Forbidden`: Session expired, revoked, or clinic suspended.

## 3. Service Worker Contract (`/sw.js`)
- **Scope**: `/site/` (admin shell assets and `/_next/static/*`).
- **Bypassed (Network-Only)**: `/api/*`, Supabase auth/storage endpoints, and non-GET requests.
