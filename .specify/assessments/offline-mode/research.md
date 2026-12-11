# Idea Research: Offline Mode & Reconnect Sync

- **Slug**: offline-mode
- **Created**: 2026-12-11
- **Evidence confidence (overall)**: low

## Users & Demand

- Clinic staff (receptionists, dentists, managers, owners) and patients could lose access to schedules, patient profiles, or clinical notes during clinic internet outages or unstable mobile connections — **ASSUMPTION** (no support tickets, outage logs, or user interviews exist in the repository) (confidence: low).
- Target markets include regions with variable broadband reliability (e.g., India, South Africa, plus US/UK/EU/ANZ) — [source: `COAX-V1-PRD.md` lines 6] (confidence: medium).

## Prior Art

- No offline mode, service worker, IndexedDB cache, or PWA manifest currently exists in the codebase (`src/` search for `offline`, `serviceWorker`, `indexedDB`, `manifest.json` returned 0 matches) — [source: `src/` codebase search] (confidence: high).
- Existing architecture is online-first: React Server Components fetch authorized data on the server, mutations use Next.js Server Actions and `/api/...` Route Handlers, and PostgreSQL RLS + HTTP-only Supabase Auth cookies enforce per-request tenant (`clinic_id`) and RBAC checks — [source: `COAX-V1-ARCHITECTURE.md` lines 19–28] (confidence: high).
- No prior specs or decisions exist in `.specify/` (`offline-mode` is the first assessment).

## Market & Context

- Dental clinic SaaS tools typically require reliable connectivity; when internet drops, clinics fall back to phone/paper notes and re-enter data later — **ASSUMPTION** (confidence: low).
- Cost of doing nothing: users see standard browser/Next.js network errors during outages and must wait for connectivity to resume before viewing schedules or recording visits — [source: `COAX-V1-ARCHITECTURE.md` lines 22–28] (confidence: medium).

## Data & Constraints

- **Multi-tenant & RBAC**: All data is strictly scoped by `clinic_id` and 9 roles via Supabase Auth HTTP-only cookies and PostgreSQL RLS (`COAX-V1-PRD.md` lines 22; `COAX-V1-ARCHITECTURE.md` lines 26–27). Caching data locally introduces device-level data residency and stale-permission risks (e.g., if a staff member is revoked or a clinic is suspended per `FR-A6`) — [source: `COAX-V1-PRD.md` lines 53; `COAX-V1-ARCHITECTURE.md` lines 26–27] (confidence: high).
- **Double-booking prevention (`FR-C3`)**: Two active appointments cannot overlap for the same dentist at the same time (`COAX-V1-PRD.md` line 65). Offline appointment creation/rescheduling cannot guarantee slot uniqueness without server coordination and will create booking conflicts on sync — [source: `COAX-V1-PRD.md` line 65] (confidence: high).
- **Sensitive clinical/patient data**: Patient medical conditions, allergies, and clinical visit notes (`COAX-V1-PRD.md` lines 20, 56–58) stored in browser storage (IndexedDB/Cache) on shared clinic front-desk computers pose privacy/compliance risks if not encrypted and cleared on logout — **ASSUMPTION** (specific compliance regime per target market not yet specified) (confidence: medium).
- **External integrations**: Transactional emails (Resend, `FR-C5`) and subscription billing (Razorpay, `COAX-V1-ARCHITECTURE.md` line 19) cannot execute offline.

## Evidence Against the Idea

- **High architectural mismatch**: The current app relies heavily on server-rendered RSCs, Server Actions, HTTP-only cookie auth, and PostgreSQL RLS (`COAX-V1-ARCHITECTURE.md` lines 19–28). Full offline read/write + sync would require substantial client-side state, local storage, sync queues, and conflict resolution.
- **No validated user demand**: There is zero documented evidence in the repository that clinics are asking for offline mode or experiencing frequent outages — **ASSUMPTION** (confidence: low).
- **Conflict & compliance risk**: Offline writes to appointments (`FR-C3`) and shared-terminal caching of clinical records create non-trivial correctness and data-exposure risks — [source: `COAX-V1-PRD.md` lines 56–65] (confidence: high).

## Gaps & Open Questions

- [NEEDS CLARIFICATION: Is there real clinic demand or outage telemetry justifying offline support?]
- [NEEDS CLARIFICATION: Would read-only offline viewing (e.g., today's schedule) solve 80% of the pain without write-sync conflicts?]
- [NEEDS CLARIFICATION: Are clinic terminals shared across multiple staff logins, and what local data retention/encryption rules apply?]
- [NEEDS CLARIFICATION: How should slot conflicts (`FR-C3`) and revoked/suspended sessions (`FR-A6`) resolve on reconnect?]

## Sources

- `COAX-V1-PRD.md` (local repository file)
- `COAX-V1-ARCHITECTURE.md` (local repository file)
- `src/` codebase search (local repository)
