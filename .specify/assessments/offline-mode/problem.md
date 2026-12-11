# Problem Definition: Clinic Continuity During Connectivity Outages

- **Slug**: offline-mode
- **Created**: 2026-12-11
- **Inputs used**: intake.md | research.md

## Problem Statement

When a dental clinic or user experiences an internet outage or unstable connection, they cannot access existing clinic schedules/records or record work in progress in COAX V1, forcing a fallback to manual paper/phone tracking and later re-entry.

## Affected Users & Stakeholders

- **Users**: Clinic staff (Receptionists, Dentists, Clinic Managers, Clinic Owners, Dental Assistants) — blocked from viewing today's appointments/patient context or recording visit/appointment updates during connectivity drops [ASSUMPTION, carried from research.md].
- **Users**: Patients — unable to view upcoming appointment details or submit booking/reschedule requests while offline [ASSUMPTION].
- **Stakeholders**: Clinic Owners & COAX Product/Engineering — responsible for operational continuity, data accuracy (preventing double-bookings), and patient data privacy on clinic devices.

## Goals

- Allow authorized clinic staff to continue core operational tasks without losing data when internet connectivity drops temporarily.
- Reconcile work performed during an outage cleanly once connectivity returns, without silent data loss or corrupted schedules.
- Preserve tenant isolation, RBAC boundaries, and patient data confidentiality on local devices.

## Non-Goals

- Supporting initial user onboarding, clinic registration, or subscription billing (Razorpay) offline.
- Guaranteeing real-time public patient booking or transactional email delivery (Resend) while disconnected.
- Replacing the authoritative cloud database (PostgreSQL) as the source of truth.

## Success Metrics

- Percentage of outage-period staff actions successfully reconciled without manual re-entry (baseline: unknown — no offline telemetry exists).
- Zero silent double-bookings (`FR-C3`) or cross-tenant/post-revocation data leaks caused by disconnected usage (baseline: 0 / online-only today).
- [NEEDS CLARIFICATION: Target maximum offline duration and clinic outage frequency baseline.]

## Cost of Inaction

Clinics with unreliable internet continue to experience workflow interruptions during outages, falling back to paper notes and manual re-entry once connectivity returns; clinics with stable broadband are unaffected.

## Open Questions

- [NEEDS CLARIFICATION: Is there validated clinic demand or outage telemetry justifying offline support?]
- [NEEDS CLARIFICATION: Which specific workflows (read-only schedule/patient view vs. clinical notes vs. appointment edits) are actually needed offline?]
- [NEEDS CLARIFICATION: Are clinic front-desk devices shared across multiple staff logins, and what local data encryption/purge rules are required?]
- [NEEDS CLARIFICATION: How should booking/slot conflicts and revoked/suspended accounts resolve upon reconnect?]
