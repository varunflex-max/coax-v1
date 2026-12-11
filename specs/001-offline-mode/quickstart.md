# Quickstart & Validation Guide: Offline Mode & Reconnect Sync

**Feature**: `001-offline-mode` | **Date**: 2026-12-11

## Prerequisites
- Dev server running (`npm run dev` on `http://localhost:3000`) or production build (`npm run build; npm start`).
- Authenticated clinic staff user in `/site/<clinic-slug>/admin`.

## Automated Verification
1. Unit & integration tests: `npm test` (Vitest tests for IndexedDB store, TTL expiry, idempotency/conflict `409` handling, and sign-out purge).
2. Typecheck & lint: `npm run typecheck` and `npm run lint`.

## End-to-End Manual / Browser Validation Scenarios
1. **Offline Schedule View (`US1`)**:
   - Open `/site/<clinic-slug>/admin/appointments` while online so today's snapshot caches.
   - Switch browser DevTools Network to **Offline** and refresh the page.
   - Verify the page renders within 2s with an **Offline** banner, `lastSyncedAt` timestamp, and today's appointments; verify "New Booking" / live-only actions show an offline-unavailable notice.
2. **Local Draft & Reconnect Sync (`US2`)**:
   - While **Offline**, edit a patient profile or clinical visit note and click Save.
   - Verify the UI records a **Pending sync** draft.
   - Switch Network back to **Online** and verify the draft syncs automatically and disappears from the pending queue.
3. **Conflict Resolution (`US2` / `FR-007`)**:
   - Open a patient record while offline, modify it, and separately update the same record on the server.
   - Reconnect and verify a `409 Conflict` prompt offers **Overwrite with Draft**, **Keep Server**, and **Copy Text**.
4. **Sign-Out Purge (`US3` / `FR-009`)**:
   - Sign out from the clinic portal and verify `coax_offline_v1` in browser DevTools → Application → IndexedDB is empty for that session.
