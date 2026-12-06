# COAX V1 — Database Architecture & Security Documentation

**Document Stage:** Stage 8 — Database Development  
**Authoritative References:** [coax-v1.md](file:///c:/Users/sanuv/Desktop/New%20folder/coax-v1.md) · [COAX-V1-PRD.md](file:///c:/Users/sanuv/Desktop/New%20folder/COAX-V1-PRD.md) · [COAX-V1-ARCHITECTURE.md](file:///c:/Users/sanuv/Desktop/New%20folder/COAX-V1-ARCHITECTURE.md)

---

## 1. Database Overview
- **Engine & Platform:** PostgreSQL via **Supabase**, using **Supabase Auth** (`auth.users`) for identity.
- **Multi-Tenancy:** Shared PostgreSQL database (`public` schema) with mandatory `clinic_id` foreign keys on all clinic-owned tables and **PostgreSQL Row Level Security (RLS)** enabled on **100% of tables (15/15)**.
- **Monetary Precision:** `NUMERIC(10, 2)` for optional treatment display prices; `subscriptions.currency` constrained to `'USD'` in V1.

---

## 2. Entity & Table Summary (15 Tables)

| # | Table | Purpose | Key Constraints |
|---|---|---|---|
| 1 | `profiles` | 1:1 user metadata linked to `auth.users(id)` | `is_platform_admin` boolean flag |
| 2 | `subscriptions` | Owner plans (7-day trial, 1-mo, 6-mo) & Razorpay IDs | `clinic_limit BETWEEN 1 AND 5`, `currency = 'USD'` |
| 3 | `clinics` | Tenant root (`<slug>.coax.com`) | Unique `slug`, `status` (`active`, `locked`, `suspended`) |
| 4 | `clinic_memberships` | Links users ↔ clinics with `roles[]` | `UNIQUE (clinic_id, user_id)`, `cardinality(roles) > 0` |
| 5 | `staff_registration_codes` | Single-use, 7-day expiring, role-bound invites | `UNIQUE (code_hash)`, `CHECK (bound_role <> 'owner')` |
| 6 | `clinic_website_configs` | Public site hero, about, colors, font, hours | `UNIQUE (clinic_id)`, hex color check |
| 7 | `treatments` | Clinic service catalogue & booking eligibility | `duration_minutes` `1..480`, `is_instant_bookable` |
| 8 | `dentist_schedules` | Weekly dentist working windows | `UNIQUE (clinic_id, dentist_membership_id, day_of_week)` |
| 9 | `schedule_change_requests` | Dentist leave & schedule-change approvals | `ends_at > starts_at` |
| 10 | `patients` | Clinic-isolated patient profiles & optional `portal_user_id` | `ON DELETE RESTRICT` to `clinics` |
| 11 | `appointments` | Instant & approval bookings | **`EXCLUDE USING gist`** prevents dentist double-booking |
| 12 | `clinical_visits` | Manual **SOAP** clinical visits (`soap_subjective`, `soap_objective`, `soap_assessment`, `soap_plan`) | `ON DELETE RESTRICT` to `patients` & `clinics` |
| 13 | `clinic_activity_logs` | Append-only clinic audit feed | No `UPDATE`/`DELETE` RLS policies |
| 14 | `webhook_events` | Razorpay webhook idempotency | Server-only (`service_role`) |
| 15 | `rate_limits` | Lightweight PostgreSQL rate-limiting table | Server-only (`service_role`) |

---

## 3. Entity Relationship Diagram

```mermaid
erDiagram
    profiles ||--o{ subscriptions : "owns"
    subscriptions ||--o{ clinics : "covers (1..5)"
    clinics ||--|| clinic_website_configs : "has"
    clinics ||--o{ clinic_memberships : "has"
    profiles ||--o{ clinic_memberships : "joins"
    clinics ||--o{ staff_registration_codes : "issues"
    clinics ||--o{ treatments : "offers"
    clinic_memberships ||--o{ dentist_schedules : "defines"
    clinic_memberships ||--o{ schedule_change_requests : "submits"
    clinics ||--o{ patients : "owns"
    patients ||--o{ appointments : "books"
    treatments ||--o{ appointments : "for"
    clinic_memberships ||--o{ appointments : "assigned dentist"
    appointments ||--o| clinical_visits : "links"
    patients ||--o{ clinical_visits : "has"
    clinics ||--o{ clinic_activity_logs : "audits"
```

---

## 4. Security & Row Level Security (RLS)
- **RLS Enabled:** `0003_rls_and_security.sql` enables RLS on all 15 tables.
- **Hardened Helper Functions:** `public.auth_has_clinic_role(target_clinic_id, allowed_roles)` and `public.auth_is_platform_admin()` use `SECURITY DEFINER` with explicit `SET search_path = public` to prevent `search_path` hijacking.
- **Clinical Privacy:** `clinical_visits` policies allow only `owner`, `manager`, `dentist`, `assistant`, `nurse`, and `hygienist` — **Receptionists and Platform Admins have zero RLS access** to clinical notes.
- **Append-Only Audit Logs:** `clinic_activity_logs` permits `SELECT` and `INSERT` for clinic staff only; no `UPDATE` or `DELETE` policies exist.
- **Server-Only Tables:** `webhook_events` and `rate_limits` have RLS enabled with zero `anon`/`authenticated` policies (accessible only via server `service_role`).

---

## 5. Migrations, Indexing & Backup/Recovery
- **Ordered Migrations (`supabase/migrations/`):**
  1. `0001_extensions_and_types.sql` — `pgcrypto`, `btree_gist`, enums, `set_updated_at()`.
  2. `0002_core_tables_and_indexes.sql` — 15 tables, constraints, `EXCLUDE USING gist`, 12 targeted indexes, triggers.
  3. `0003_rls_and_security.sql` — RLS enablement, helper functions, and per-table policies.
- **Applying Migrations (once Supabase CLI / project is linked):**
  - Local: `supabase db reset`
  - Staging / Production (only after owner approval): `supabase db push`
- **Backup & Recovery:** Supabase Pro plans include automated daily backups and Point-in-Time Recovery (PITR); free-tier projects require scheduled `pg_dump` exports via CI/ops before any schema migration. Never run destructive `DROP TABLE` migrations on production without an approved rollback plan and fresh backup.
