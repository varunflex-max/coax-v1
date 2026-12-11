# Concept: Offline Mode & Reconnect Sync

- **Slug**: offline-mode
- **Created**: 2026-12-11
- **Recommended option**: Option A — Read-Only Schedule Cache + Local Form Drafts (pending demand validation)

## Options

### Option A — Read-Only Schedule Cache + Local Form Drafts (Smallest Thing That Could Work)
- **Sketch**: Clinic staff can view a recently synced snapshot of today's appointments and basic schedule context when offline, and any in-progress form entries (e.g., clinical notes or patient updates) are preserved locally as drafts with a clear "Offline — changes not synced" indicator until connectivity returns and the user submits/retries them.
- **Appetite**: small (days to ~1 week)
- **Trade-offs**: Avoids distributed write-conflict resolution and double-booking hazards (`FR-C3`) while preventing lost work during brief drops. Sacrifices true offline appointment creation/status changes and multi-page offline browsing.
- **Rabbit holes**: Caching sensitive patient medical data on shared front-desk devices without clear logout/expiry purge; handling stale auth sessions on reconnect.

### Option B — Full Offline Read/Write Queue + Conflict Resolution
- **Sketch**: Staff can browse cached patient records and schedules, create/update appointments, check-ins, and clinical visits while disconnected, with a background outbox that replays queued mutations upon reconnect and surfaces a conflict-resolution UI when server state changed in the meantime.
- **Appetite**: large (months)
- **Trade-offs**: Delivers full continuity during extended outages, but requires major client-side state/storage, sync protocol, conflict UX for overlapping dentist slots (`FR-C3`), and strict device-level encryption/revocation handling (`FR-A6`).
- **Rabbit holes**: Double-booking resolution UX, partial sync failures, schema/migration drift between cached client data and server, and shared-terminal privacy compliance.

### Option C — Do Nothing / Defer for V1
- **Sketch**: Keep COAX V1 strictly online-first and rely on standard browser/network error handling during outages, revisiting offline support only if clinic telemetry or customer requests show outages are a top pain point.
- **Appetite**: small (0 build effort)
- **Trade-offs**: Zero engineering cost, zero sync/privacy surface area, keeps solo-developer modular monolith simple (`COAX-V1-PRD.md` line 24). Sacrifices resilience for clinics on unstable connections.
- **Rabbit holes**: None in engineering; risk of losing clinics in low-connectivity regions if outages are frequent.

## Recommendation

**Option A — Read-Only Schedule Cache + Local Form Drafts** (contingent on validating actual clinic demand). It addresses the most painful part of brief connectivity drops (losing in-progress notes and losing visibility into today's schedule) within a `small` appetite, while avoiding the `large` complexity and double-booking (`FR-C3`) / compliance risks of Option B.

## Out of Scope (for the recommended option)

- Offline appointment booking or rescheduling (both staff and public patient portal).
- Full offline patient medical history browsing across all historical records.
- Background multi-device conflict resolution or offline payment/email execution.
- Offline onboarding, clinic registration, or platform-admin operations.

## Assumptions to Validate

- Clinics actually experience connectivity drops frequently enough to justify even a `small` investment.
- Brief outages (minutes) and losing in-progress form text—rather than multi-hour total offline operation—represent the primary user pain.
- Clinic front-desk devices can safely clear cached snapshots on sign-out or clinic suspension.
