# Decision: Offline Mode & Reconnect Sync

- **Slug**: offline-mode
- **Decided**: 2026-12-11
- **Verdict**: needs-clarification
- **Artifacts reviewed**: intake.md | research.md | problem.md | concept.md

## Scorecard

| Criterion | Rating | Justification |
|-----------|--------|---------------|
| Problem validity | adequate | Connectivity drops on cloud-only SaaS plausibly disrupt clinic workflows (`problem.md`), though frequency and severity are unmeasured. |
| Evidence strength | weak | Zero user requests, support tickets, or outage telemetry exist in the repository; demand is currently an `ASSUMPTION` (`research.md`). |
| Value vs. inaction | unknown | Cannot weigh value against doing nothing without knowing how often clinics actually lose connectivity (`problem.md`, `research.md`). |
| Feasibility / appetite | adequate | Option A (Read-Only Schedule Cache + Local Form Drafts) fits a `small` appetite without `FR-C3` double-booking complexity (`concept.md`). |
| Strategic fit | adequate | Option A aligns with V1's solo-developer-friendly modular monolith (`COAX-V1-PRD.md` line 24), whereas Option B conflicts with it. |
| Risk posture | adequate | Key risks (shared-terminal patient data privacy, `FR-A6` suspension/revocation, `FR-C3` slot conflicts) are identified in `research.md` and `concept.md`, though local purge/encryption rules still need confirmation. |

## Verdict & Rationale

**`needs-clarification`** — While Option A in `concept.md` provides a credible, small-appetite path for brief outages, **evidence strength is `weak`** (`research.md`): there is no documented clinic demand or outage data yet, and value vs. inaction is `unknown`. Per the assessment gate rules, we should not proceed to `/speckit-specify` until real user demand and the minimum required offline scope (read-only + drafts vs. full offline writes) are validated.

## If needs-clarification

- **Blocking questions**:
  - [NEEDS CLARIFICATION: Who requested offline mode, and is there observed clinic demand or outage telemetry showing how often connectivity drops occur?]
  - [NEEDS CLARIFICATION: Would Option A (read-only today's schedule + local form drafts) satisfy users, or is full offline appointment/clinical-visit creation required?]
  - [NEEDS CLARIFICATION: Are clinic front-desk devices shared across multiple staff logins, and what local data encryption/auto-purge rules are required for patient records?]
- **Revisit stage**: research
