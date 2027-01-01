# COAX V1 — System Architecture & Technical Design

**Document Stage:** Stage 3 — System Architecture & Technical Design  
**Status:** Approved (Ready for Stage 4 on Owner Go-Ahead)  
**Authoritative References:** [coax-v1.md](file:///c:/Users/sanuv/Desktop/New%20folder/coax-v1.md) · [COAX-V1-PRD.md](file:///c:/Users/sanuv/Desktop/New%20folder/COAX-V1-PRD.md)  
**Repository Note:** `AGENTS.md` is not present in the repository; all constraints are derived from `coax-v1.md` and `COAX-V1-PRD.md`.

### Decision Classification Legend
Throughout this document, every technical item is tagged as:
- **[APPROVED]** — Locked in from Stage 1 / Stage 2 (`coax-v1.md`, `COAX-V1-PRD.md`, and `Q1–Q19`).
- **[PROPOSED]** — Recommended technical design by the architect; requires your Stage 3 approval.
- **[ASSUMPTION]** — Practical technical assumption made where requirements were silent.
- **[OPEN / AUTH REQUIRED]** — Unresolved technical detail or decision requiring explicit owner authorization before Stage 4.

---

## 1. System Architecture Overview

COAX V1 is a **Modular Monolith** **[APPROVED]** built on a single Next.js (App Router) + TypeScript codebase deployed to **Cloudflare Workers** (via the OpenNext adapter), backed by **Supabase (PostgreSQL + Supabase Auth + Supabase Storage)**, **Resend** for transactional email, and **Razorpay** for USD subscription billing **[APPROVED via Q1/Q3]**.

### Request & Data Flow
1. **Subdomain Routing (Next.js Middleware):** Every incoming HTTP request inspects the `Host` header:
   - `app.coax.com` (or root domain) serves onboarding, owner multi-clinic portal, staff code-joining, and `/platform-admin`.
   - `<clinic-slug>.coax.com` rewrites internally to the clinic's public website (`/site/[slug]`) or private clinic portal (`/site/[slug]/admin`, plus `/site/[slug]/patient` for the optional patient portal).
2. **Frontend → Backend:** React Server Components (RSC) fetch initial authorized data directly on the server; client mutations use **Next.js Server Actions** (for UI forms/mutations) and **Next.js Route Handlers** (`/api/...` for webhooks such as Razorpay and public/REST endpoints where needed).
3. **Validation & Auth Guard:** Every Server Action and Route Handler validates input with **Zod**, verifies the **Supabase Auth** session (via HTTP-only cookies), resolves the active `clinic_id` and user's clinic roles, and checks RBAC permissions before touching the database.
4. **Database & RLS:** Queries execute against **Supabase PostgreSQL** using the authenticated user's JWT so **Row Level Security (RLS)** enforces tenant (`clinic_id`) and role boundaries at the database layer. Privileged cross-tenant/system operations (e.g., Razorpay webhook processing, Platform Admin suspension, guest booking patient matching) use a tightly scoped server-only Supabase service-role client after explicit server-side authorization.
5. **Email & Billing:** Domain services emit transactional emails via **Resend** and manage subscription checkout/webhooks via **Razorpay**.

---

## 2. System Architecture Diagram

```mermaid
flowchart TB
    subgraph Clients["Clients (Browser)"]
        PUB["Patient / Public Visitor\n(<slug>.coax.com)"]
        PAT["Patient Portal (Optional)\n(<slug>.coax.com/patient)"]
        ADM["Clinic Owner / Manager / Staff\n(<slug>.coax.com/admin & app.coax.com)"]
        PADM["COAX Platform Admin\n(app.coax.com/platform-admin)"]
    end

    subgraph Workers["Cloudflare Workers — Next.js Modular Monolith (App Router + OpenNext)"]
        MW["Edge Middleware\n(Host Subdomain Rewrite + Session Refresh)"]
        RSC["React Server Components & Tailwind UI"]
        SA["Server Actions & API Route Handlers\n(Zod Validation + Auth/RBAC/Tenant Guards)"]
        subgraph Modules["Backend Domain Modules"]
            M_AUTH["Auth & Onboarding\n(Owner vs Staff Flows)"]
            M_CLINIC["Clinics, Website & Treatments"]
            M_STAFF["Staff, Codes & Schedules"]
            M_PAT["Patients & Clinical Records"]
            M_APPT["Appointments & Slot Engine"]
            M_SUB["Subscriptions & Razorpay Adapter"]
            M_NOTIF["Email & Activity Audit"]
        end
    end

    subgraph Supabase["Supabase Platform"]
        AUTH["Supabase Auth\n(JWT + HTTP-only Cookies)"]
        PG["PostgreSQL + RLS\n(Shared DB, clinic_id Scoped)"]
        STOR["Supabase Storage\n(Clinic Logos & Website Images)"]
    end

    subgraph External["External Services"]
        RESEND["Resend\n(Transactional Emails)"]
        RAZ["Razorpay\n(USD Subscriptions & Webhooks)"]
    end

    PUB & PAT & ADM & PADM --> MW
    MW --> RSC --> SA
    SA --> Modules
    M_AUTH --> AUTH
    Modules --> PG
    M_CLINIC --> STOR
    M_NOTIF --> RESEND
    M_SUB --> RAZ
    RAZ -- "Webhooks (/api/webhooks/razorpay)" --> SA
```

---

## 3. Multi-Tenant Architecture

### 3.1 Core Tenant Model **[APPROVED]**
- **Tenant unit:** `clinics` table (`clinic_id` UUID).
- **Isolation strategy:** Shared PostgreSQL database with `clinic_id` foreign key on every tenant-owned table and mandatory **PostgreSQL Row Level Security (RLS)** **[APPROVED via Q16]**.
- **Multi-clinic users:**
  - **Owners/Managers** can own/manage up to 5 clinics via `subscriptions` + `clinic_memberships`.
  - **Staff** can belong to multiple clinics if invited via each clinic's registration code (`clinic_memberships`), with strictly isolated per-clinic roles **[APPROVED via Q8]**.

### 3.2 Active Clinic Context Resolution **[PROPOSED]**
1. When accessing `<slug>.coax.com/admin`, middleware resolves `slug` → `clinic_id` (cached lookup or server-side query).
2. Every server-side handler verifies that the authenticated `user_id` has an `active` row in `clinic_memberships` for that exact `clinic_id` (or is the `owner_user_id` via membership).
3. On `app.coax.com`, an Owner/Manager's clinic switcher redirects them to `<selected-slug>.coax.com/admin` (or sets an active clinic route param), ensuring the URL itself is always unambiguously scoped to one `clinic_id`.

### 3.3 Preventing Cross-Clinic Vulnerabilities
| Vulnerability | How COAX V1 Prevents It |
|---|---|
| **IDOR (guessing another clinic's `patient_id` or `appointment_id`)** | Every query filters by `AND clinic_id = :activeClinicId`, AND PostgreSQL RLS checks `clinic_id` against `auth.uid()`'s `clinic_memberships`. Even if a valid UUID from Clinic B is passed, 0 rows are returned. |
| **Client-supplied `clinic_id` spoofing** | Server Actions derive `clinic_id` from the verified subdomain/route + membership check, never trusting a raw `clinic_id` from client form state without membership verification. |
| **Role bleed across clinics** | Roles live on `clinic_memberships(user_id, clinic_id, roles[])`, never globally on `users`. Being a Dentist in Clinic A grants zero access in Clinic B. |
| **Admin/Staff onboarding mix-up** | Staff registration codes are bound to a single `clinic_id` and non-owner role; the staff join endpoint cannot create clinics or assign `owner`. |

---

## 4. Authentication and Account Architecture

### 4.1 Identity Layer **[APPROVED]**
- **Supabase Auth** manages credentials, password resets, email verification, and JWT sessions (stored in HTTP-only, `Secure`, `SameSite=Lax` cookies via `@supabase/ssr`).
- `profiles` table (1:1 with `auth.users`) stores `full_name`, `phone`, `is_platform_admin` (boolean, default `false`), and timestamps.

### 4.2 Strictly Separate Onboarding Flows **[APPROVED]**

#### Flow A: Clinic Owner / Manager Onboarding (`app.coax.com/onboarding/owner`)
1. User signs up / logs in via Supabase Auth.
2. User selects a plan: **7-day free trial** (1 clinic, no card) or **1-month / 6-month Razorpay USD plan**.
3. User registers Clinic 1 (and up to 5 clinics total, subject to plan limit).
4. System creates `subscriptions` row, `clinics` row, and `clinic_memberships` row with `roles = ['owner']` (plus optional `['dentist']` if solo practitioner **[APPROVED via Q7]**).
5. User enters `<slug>.coax.com/admin`.

#### Flow B: Clinic Staff Onboarding (`app.coax.com/onboarding/staff` or `<slug>.coax.com/join`)
1. Owner/Manager generates a **single-use, expiring (7-day), role-bound** registration code in `/admin/staff`.
2. Staff member opens the **staff onboarding** page (completely separate from owner clinic-creation), signs up / logs in via Supabase Auth, and enters the registration code.
3. Server validates the hashed code (`unused`, `expires_at > now()`, `revoked_at IS NULL`), atomically marks it `used`, and inserts/updates `clinic_memberships` for that `clinic_id` with the **code's bound role**.
4. Staff member is redirected to `<slug>.coax.com/admin`.

#### Flow C: Optional Patient Account (`<slug>.coax.com/patient`) **[APPROVED via Q12]**
- Patients can book as **guests** (no auth required) or optionally sign up / sign in via Supabase Auth to view upcoming appointments and cancel/reschedule at that clinic.

---

## 5. RBAC Architecture and Permission Matrix

### 5.1 Role Representation **[PROPOSED]**
- `clinic_memberships.roles` is a `clinic_role[]` array (supporting multi-role users such as `['owner', 'dentist']` **[APPROVED via Q7]**).
- Effective permissions for a request = **union of permissions** of all roles held by the user in the **active `clinic_id`**.
- **Platform Admin** is a platform-level flag (`profiles.is_platform_admin = true`) restricted exclusively to `/platform-admin` and **explicitly blocked by RLS** from reading `patients` or `clinical_visits`.

### 5.2 Detailed Permission Matrix

*(Legend: `C` = Create, `R` = Read, `U` = Update, `D` = Delete, `Own` = Own records only, `—` = No access)*

| Resource / Action | Owner | Manager | Receptionist | Dentist | Asst / Nurse / Hygienist | Patient (Portal) | Platform Admin |
|---|---|---|---|---|---|---|---|
| **Subscription & Razorpay Billing** | CRUD | — | — | — | — | — | R (status) |
| **Clinic Create / Delete** | C, R, U, D | R, U (settings) | — | — | — | — | R, Suspend |
| **Website & Branding** | C, R, U | C, R, U | — | — | — | R (public) | — |
| **Treatment Catalogue** | C, R, U, D | C, R, U, D | R | R | R | R (public) | — |
| **Staff & Invite Codes** | C, R, U, D | C, R, U, D | — | — | — | — | — |
| **Dentist Working Hours** | C, R, U, D | C, R, U, D | R, U | Own (R) | R | R (slots) | — |
| **Leave / Schedule Requests** | R, Approve | R, Approve | R, Approve* | C, R (Own) | — | — | — |
| **Patient Profiles & Contacts** | C, R, U, D | C, R, U | C, R, U | R, U | R | Own (R, U) | — |
| **Medical Conditions & Allergies** | C, R, U | C, R, U | R, U (intake) | C, R, U | R | — | — |
| **Appointments** | C, R, U, D | C, R, U, D | C, R, U | R (Own), U (status) | R | C, R, Cancel/Resched (Own) | — |
| **Clinical Visit Records & Notes** | C, R, U | C, R, U* | **— (Blocked)** | C, R, U | R, Assist* | **— (Blocked)** | **— (Blocked)** |
| **Operations Dashboard & Audit Feed** | R | R | R (Ops only) | R (Own) | R (Ops only) | — | R (Platform) |

*\*Manager clinical access and Assistant/Nurse/Hygienist note-assisting follow clinic policy; Receptionist & Platform Admin are hard-blocked from clinical notes at both API and RLS layers.*

---

## 6. Database Schema Design

All tables reside in PostgreSQL (`public` schema). Every tenant table has `clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE`, `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`, and `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`.

*(Design only — no migrations generated in Stage 3.)*

### 6.1 Platform & Accounts
1. **`profiles`**
   - `id` (UUID, PK, FK → `auth.users.id` ON DELETE CASCADE)
   - `full_name` (TEXT, NOT NULL), `email` (TEXT, NOT NULL), `phone` (TEXT, NULL)
   - `is_platform_admin` (BOOLEAN, NOT NULL DEFAULT false)
   - `created_at`, `updated_at`
2. **`subscriptions`**
   - `id` (UUID, PK), `owner_user_id` (UUID, NOT NULL, FK → `profiles.id`)
   - `plan_type` (ENUM: `'trial' | 'monthly' | 'six_month'`, NOT NULL)
   - `clinic_limit` (SMALLINT, NOT NULL, CHECK `1 <= clinic_limit <= 5`)
   - `status` (ENUM: `'trialing' | 'active' | 'past_due' | 'locked' | 'cancelled'`, NOT NULL)
   - `razorpay_customer_id` (TEXT, NULL), `razorpay_subscription_id` (TEXT, NULL, UNIQUE)
   - `trial_ends_at` (TIMESTAMPTZ, NULL), `current_period_start` (TIMESTAMPTZ, NULL), `current_period_end` (TIMESTAMPTZ, NULL)
   - `pending_clinic_limit` (SMALLINT, NULL — for next-cycle downgrades **[PROPOSED]**)
3. **`clinics`**
   - `id` (UUID, PK), `subscription_id` (UUID, NOT NULL, FK → `subscriptions.id`)
   - `owner_user_id` (UUID, NOT NULL, FK → `profiles.id`)
   - `name` (TEXT, NOT NULL), `slug` (TEXT, NOT NULL, UNIQUE — lowercase alphanumeric + hyphen)
   - `timezone` (TEXT, NOT NULL DEFAULT `'UTC'`), `email` (TEXT, NULL), `phone` (TEXT, NULL), `address` (TEXT, NULL)
   - `status` (ENUM: `'active' | 'locked' | 'suspended'`, NOT NULL DEFAULT `'active'`)
   - `deleted_at` (TIMESTAMPTZ, NULL — soft delete)
4. **`clinic_memberships`**
   - `id` (UUID, PK), `clinic_id` (UUID, NOT NULL, FK → `clinics.id`), `user_id` (UUID, NOT NULL, FK → `profiles.id`)
   - `roles` (clinic_role[], NOT NULL — non-empty array), `status` (ENUM: `'active' | 'inactive'`, NOT NULL DEFAULT `'active'`)
   - `display_title` (TEXT, NULL), `bio` (TEXT, NULL), `avatar_url` (TEXT, NULL) *(used for dentist profiles)*
   - **UNIQUE** `(clinic_id, user_id)` · **INDEX** `(user_id, status)`
5. **`staff_registration_codes`**
   - `id` (UUID, PK), `clinic_id` (UUID, NOT NULL, FK → `clinics.id`)
   - `code_hash` (TEXT, NOT NULL, UNIQUE — SHA-256 of high-entropy code)
   - `bound_role` (clinic_role, NOT NULL, CHECK `bound_role <> 'owner'`)
   - `invited_email` (TEXT, NULL), `expires_at` (TIMESTAMPTZ, NOT NULL)
   - `created_by` (UUID, NOT NULL, FK → `profiles.id`), `used_by` (UUID, NULL, FK → `profiles.id`)
   - `used_at` (TIMESTAMPTZ, NULL), `revoked_at` (TIMESTAMPTZ, NULL)

### 6.2 Clinic Website & Treatments
6. **`clinic_website_configs`**
   - `id` (UUID, PK), `clinic_id` (UUID, NOT NULL, UNIQUE, FK → `clinics.id`)
   - `hero_title` (TEXT, NOT NULL), `hero_subtitle` (TEXT, NULL), `about_text` (TEXT, NULL)
   - `logo_url` (TEXT, NULL), `hero_image_url` (TEXT, NULL)
   - `primary_color` (TEXT, NOT NULL DEFAULT `'#0F766E'`), `font_family` (TEXT, NOT NULL DEFAULT `'Inter'`)
   - `opening_hours` (JSONB, NOT NULL DEFAULT `'{}'`), `is_published` (BOOLEAN, NOT NULL DEFAULT true)
7. **`treatments`**
   - `id` (UUID, PK), `clinic_id` (UUID, NOT NULL, FK → `clinics.id`)
   - `name` (TEXT, NOT NULL), `description` (TEXT, NULL), `duration_minutes` (SMALLINT, NOT NULL, CHECK `duration_minutes > 0`)
   - `is_instant_bookable` (BOOLEAN, NOT NULL DEFAULT false), `display_price_usd` (NUMERIC(10,2), NULL)
   - `is_active` (BOOLEAN, NOT NULL DEFAULT true)
   - **INDEX** `(clinic_id, is_active)`

### 6.3 Dentist Schedules & Leave
8. **`dentist_schedules`**
   - `id` (UUID, PK), `clinic_id` (UUID, NOT NULL, FK → `clinics.id`)
   - `dentist_membership_id` (UUID, NOT NULL, FK → `clinic_memberships.id`)
   - `day_of_week` (SMALLINT, NOT NULL, CHECK `0 <= day_of_week <= 6`)
   - `start_time` (TIME, NOT NULL), `end_time` (TIME, NOT NULL, CHECK `end_time > start_time`)
   - `is_active` (BOOLEAN, NOT NULL DEFAULT true)
   - **UNIQUE** `(clinic_id, dentist_membership_id, day_of_week)`
9. **`schedule_change_requests`**
   - `id` (UUID, PK), `clinic_id` (UUID, NOT NULL, FK → `clinics.id`)
   - `dentist_membership_id` (UUID, NOT NULL, FK → `clinic_memberships.id`)
   - `request_type` (ENUM: `'leave' | 'schedule_change'`, NOT NULL)
   - `starts_at` (TIMESTAMPTZ, NOT NULL), `ends_at` (TIMESTAMPTZ, NOT NULL, CHECK `ends_at > starts_at`)
   - `reason` (TEXT, NULL), `status` (ENUM: `'pending' | 'approved' | 'rejected'`, NOT NULL DEFAULT `'pending'`)
   - `reviewed_by` (UUID, NULL, FK → `profiles.id`), `reviewed_at` (TIMESTAMPTZ, NULL)

### 6.4 Patients, Appointments & Clinical Records
10. **`patients`**
    - `id` (UUID, PK), `clinic_id` (UUID, NOT NULL, FK → `clinics.id`)
    - `portal_user_id` (UUID, NULL, FK → `profiles.id` — linked if patient uses optional portal)
    - `full_name` (TEXT, NOT NULL), `email` (TEXT, NULL), `phone` (TEXT, NOT NULL)
    - `date_of_birth` (DATE, NULL), `address` (TEXT, NULL), `emergency_contact` (TEXT, NULL)
    - `medical_conditions` (TEXT, NULL), `allergies` (TEXT, NULL)
    - `deleted_at` (TIMESTAMPTZ, NULL)
    - **INDEX** `(clinic_id, phone)` · **INDEX** `(clinic_id, email)` · **INDEX** `(portal_user_id)`
11. **`appointments`**
    - `id` (UUID, PK), `clinic_id` (UUID, NOT NULL, FK → `clinics.id`)
    - `patient_id` (UUID, NOT NULL, FK → `patients.id`)
    - `treatment_id` (UUID, NOT NULL, FK → `treatments.id`)
    - `dentist_membership_id` (UUID, NULL, FK → `clinic_memberships.id` — nullable while `requested`)
    - `booking_type` (ENUM: `'instant' | 'approval'`, NOT NULL)
    - `starts_at` (TIMESTAMPTZ, NOT NULL), `ends_at` (TIMESTAMPTZ, NOT NULL, CHECK `ends_at > starts_at`)
    - `status` (ENUM: `'requested' | 'confirmed' | 'checked_in' | 'completed' | 'cancelled' | 'no_show' | 'rescheduled'`, NOT NULL)
    - `patient_notes` (TEXT, NULL), `cancellation_reason` (TEXT, NULL)
    - **INDEX** `(clinic_id, starts_at)` · **INDEX** `(clinic_id, dentist_membership_id, starts_at)`
    - **Double-Booking Exclusion Constraint (`btree_gist`) [PROPOSED]:**
      `EXCLUDE USING gist (clinic_id WITH =, dentist_membership_id WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&) WHERE (dentist_membership_id IS NOT NULL AND status IN ('confirmed', 'checked_in'))`
12. **`clinical_visits`**
    - `id` (UUID, PK), `clinic_id` (UUID, NOT NULL, FK → `clinics.id`)
    - `appointment_id` (UUID, NULL, FK → `appointments.id`), `patient_id` (UUID, NOT NULL, FK → `patients.id`)
    - `dentist_membership_id` (UUID, NOT NULL, FK → `clinic_memberships.id`)
    - `visit_at` (TIMESTAMPTZ, NOT NULL DEFAULT now())
    - `treatments_performed` (JSONB, NOT NULL DEFAULT `'[]'`)
    - `medical_conditions_snapshot` (TEXT, NULL), `allergies_snapshot` (TEXT, NULL)
    - `clinical_notes` (TEXT, NOT NULL)
    - **INDEX** `(clinic_id, patient_id, visit_at DESC)`

### 6.5 Audit & Billing Idempotency
13. **`clinic_activity_logs`**
    - `id` (UUID, PK), `clinic_id` (UUID, NOT NULL, FK → `clinics.id`)
    - `actor_user_id` (UUID, NULL, FK → `profiles.id`), `action` (TEXT, NOT NULL)
    - `entity_type` (TEXT, NOT NULL), `entity_id` (UUID, NULL), `summary` (TEXT, NOT NULL)
    - `created_at` (TIMESTAMPTZ, NOT NULL DEFAULT now())
    - **INDEX** `(clinic_id, created_at DESC)`
14. **`webhook_events`** *(Razorpay idempotency)*
    - `id` (TEXT, PK — Razorpay `event_id`), `event_type` (TEXT, NOT NULL), `processed_at` (TIMESTAMPTZ, NOT NULL DEFAULT now())

---

## 7. Entity Relationship Diagram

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
    clinics ||--o{ patients : "manages"
    profiles ||--o{ patients : "optional portal link"
    patients ||--o{ appointments : "books"
    treatments ||--o{ appointments : "for"
    clinic_memberships ||--o{ appointments : "assigned dentist"
    appointments ||--o| clinical_visits : "produces"
    patients ||--o{ clinical_visits : "has"
    clinic_memberships ||--o{ clinical_visits : "recorded by"
    clinics ||--o{ clinic_activity_logs : "logs"
```

---

## 8. Backend Module Architecture

COAX V1 uses a **Modular Monolith** under `src/modules/<domain>/`. Modules communicate through typed TypeScript service functions (never via internal HTTP calls) and never import another module's internal database queries directly.

| Module | Responsibility | Dependencies | Authorization |
|---|---|---|---|
| `auth` | Supabase Auth helpers, session resolution, `profiles` sync, Owner vs Staff onboarding flows | `subscriptions`, `staff` | Public / Authenticated |
| `subscriptions` | Trial creation, Razorpay checkout/upgrade, webhook state sync, 5-clinic cap check | `clinics`, `notifications` | Owner only |
| `clinics` | Clinic CRUD, slug validation, clinic switcher, timezone/status | `subscriptions` | Owner (create/delete), Manager (settings) |
| `website` | `clinic_website_configs` & `treatments` CRUD, public site data loader | `clinics`, `staff` | Public read (active), Owner/Manager write |
| `staff` | Role-bound invite codes, `clinic_memberships`, dentist schedules, leave requests | `clinics`, `notifications` | Owner/Manager (codes/approvals), Dentist (own) |
| `patients` | Patient CRUD, medical conditions/allergies, guest matching, optional portal view | `clinics`, `audit` | RBAC per §5.2; Patient (own) |
| `appointments` | Availability slot calculation, instant & approval booking, status transitions, conflict guard | `treatments`, `staff`, `patients`, `notifications`, `audit` | Public (book), RBAC per §5.2 |
| `clinical-records` | `clinical_visits` CRUD, clinical notes, condition/allergy snapshots | `patients`, `appointments`, `audit` | Dentist / permitted clinical roles; Receptionist blocked |
| `dashboard` | Aggregated operational counts & `clinic_activity_logs` feed | `patients`, `appointments`, `clinical-records`, `audit` | Clinic staff (scoped by role) |
| `notifications` | Resend email templates & dispatchers (auth, invites, booking lifecycle, reminders) | Resend HTTPS API | Internal service calls |
| `platform-admin` | `/platform-admin` queries (clinics, subscriptions) & suspend/reactivate actions | `clinics`, `subscriptions` | `is_platform_admin = true` only |

---

## 9. API and Server Function Design

### 9.1 Conventions **[PROPOSED]**
- **Server Actions** (`"use server"`) handle all authenticated UI mutations and public booking form submissions.
- **Route Handlers** (`app/api/...`) are reserved for:
  1. `/api/webhooks/razorpay` (HMAC-SHA256 signature verified).
  2. `/api/auth/callback` (Supabase Auth PKCE callback).
  3. `/api/cron/appointment-reminders` (scheduled reminder trigger secured by `CRON_SECRET`).
- **Standard Execution Pipeline** (shared `withClinicAuth(requiredPermission)` wrapper):
  1. Parse & validate input with **Zod** (`400 Bad Request` / typed field errors on failure).
  2. Verify **Supabase Auth** user session (`401 Unauthorized`).
  3. Resolve `clinic_id` and verify active `clinic_memberships` + clinic `status === 'active'` (`403 Forbidden` / `402 Locked`).
  4. Verify RBAC permission (`403 Forbidden`).
  5. Execute database operation & emit `clinic_activity_logs` entry.
  6. Return `{ ok: true, data }` or `{ ok: false, error: { code, message } }` (never leak stack traces or SQL errors).

### 9.2 Core Operations Summary
- **Onboarding:** `startTrialAction`, `createRazorpaySubscriptionAction`, `registerClinicAction`, `redeemStaffCodeAction`.
- **Website & Treatments:** `updateWebsiteConfigAction`, `upsertTreatmentAction`, `getPublicClinicData(slug)`.
- **Staff & Schedules:** `generateStaffCodeAction`, `revokeStaffCodeAction`, `upsertDentistScheduleAction`, `submitLeaveRequestAction`, `reviewLeaveRequestAction`.
- **Patients & Clinical:** `upsertPatientAction`, `searchPatientsQuery` (paginated), `createClinicalVisitAction`, `updateClinicalVisitAction`.
- **Appointments:** `getAvailableSlotsQuery(clinicId, treatmentId, date)`, `createInstantBookingAction`, `createApprovalRequestAction`, `confirmAppointmentAction`, `updateAppointmentStatusAction`, `cancelOrRescheduleAction`.
- **Platform Admin:** `listPlatformClinicsQuery`, `toggleClinicSuspensionAction`.

---

## 10. Appointment and Scheduling Architecture

### 10.1 Status Lifecycle
- **Instant Booking:** `confirmed` → `checked_in` → `completed` (or `cancelled` / `no_show` / `rescheduled`).
- **Approval-Based Booking:** `requested` → `confirmed` (staff assigns dentist + slot) → `checked_in` → `completed` (or `cancelled` / `no_show` / `rescheduled`).

### 10.2 Slot Calculation & Timezone Handling **[PROPOSED]**
- All timestamps are stored in PostgreSQL as **`TIMESTAMPTZ` (UTC)** and converted to `clinics.timezone` (IANA string, e.g., `America/New_York`, `Asia/Kolkata`, `Europe/London`) for slot generation and UI display.
- Available slots for `(clinic_id, treatment_id, local_date)` are computed server-side from:
  1. `dentist_schedules` for that `day_of_week`
  2. Minus approved `schedule_change_requests` (`leave`) overlapping that day
  3. Minus existing `appointments` with `status IN ('confirmed', 'checked_in')`
  4. Chunked by `treatments.duration_minutes`.

### 10.3 Concurrency & Double-Booking Prevention **[PROPOSED]**
- If two patients click the same instant-booking slot simultaneously, both pass the initial availability check, but the **PostgreSQL `EXCLUDE USING gist` constraint** on `appointments` rejects the second `INSERT` with SQLSTATE `23P01` (`exclusion_violation`).
- The Server Action catches `23P01` and returns a clean, user-friendly error (`SLOT_UNAVAILABLE: "This time slot was just booked. Please choose another time."`), guaranteeing zero double bookings without distributed locks.

---

## 11. Public Clinic Website Architecture

- **Routing:** `middleware.ts` extracts `<slug>` from `<slug>.coax.com` and rewrites:
  - `/` → `/site/[slug]` (public clinic website)
  - `/book` → `/site/[slug]/book` (public booking flow)
  - `/patient/*` → `/site/[slug]/patient/*` (optional patient portal)
  - `/admin/*` → `/site/[slug]/admin/*` (private clinic portal)
- **Public vs. Private Data Boundary:** Public routes query **only** `clinics` (name, slug, public contact, timezone, status), `clinic_website_configs` (published), `treatments` (`is_active = true`), and public dentist fields (`display_title`, `bio`, `avatar_url` from `clinic_memberships` where `'dentist' = ANY(roles)`). Private tables (`patients`, `clinical_visits`, `clinic_activity_logs`, `staff_registration_codes`) are never queried by public routes.
- **Performance & SEO:** Dynamic `generateMetadata` per clinic slug; `clinics.status !== 'active'` renders a clean "Clinic Unavailable" notice.

---

## 12. Subscription and Razorpay Architecture

*(Razorpay is an owner-approved addition from `Q1` and `Q3`.)*

- **Approved Plans (Immutable):**
  - Trial: 7 days, 1 clinic, `$0`, no card upfront.
  - Monthly: 1 clinic `$59` · 2 clinics `$79` · 3 clinics `$99` · 4–5 clinics `$110`.
  - 6-Month: 1 clinic `$329` · 2–5 clinics `$399` (single upfront payment, auto-renews via Razorpay).
- **Hard Cap:** `registerClinicAction` rejects creation if active clinic count for `subscription_id` is `>= 5`.
- **Mid-Cycle Tier Changes:**
  - **Upgrade** (e.g., 1 → 2 clinics): User initiates Razorpay payment for the tier difference; webhook/verification updates `clinic_limit` and activates the new clinic.
  - **Downgrade** (removing a clinic): Marks clinic deleted/archived and sets `pending_clinic_limit`; `clinic_limit` and billing tier adjust on the next Razorpay renewal cycle.
- **Expiry / Suspension Enforcement:** When `subscriptions.status IN ('locked', 'cancelled')` or `trial_ends_at < now()` without active subscription, `clinics.status` transitions to `'locked'`, blocking `/admin` mutations and `<slug>.coax.com` public booking while retaining all data.

---

## 13. Security and Data Protection Architecture

- **PostgreSQL RLS:** Enabled on **100% of tables**. Helper SQL function `auth_has_clinic_role(target_clinic_id UUID, allowed_roles clinic_role[])` evaluates `clinic_memberships` for `auth.uid()`. `clinical_visits` RLS explicitly excludes `receptionist` and `is_platform_admin`.
- **Auth & Sessions:** Supabase Auth with HTTP-only cookies, PKCE flow, and Next.js Server Action origin checking (built-in CSRF protection).
- **Input & Output Safety:** Zod schemas on all inputs; React auto-escaping (XSS); parameterized Supabase/SQL queries (SQLi).
- **Registration Code Security:** Generated using `crypto.randomBytes(16)`, stored as SHA-256 `code_hash` (plaintext shown once), single-use, 7-day expiry, revocable.
- **Rate Limiting [PROPOSED]:** Lightweight rate limiting on public booking, login, and staff code redemption endpoints (e.g., Cloudflare Worker edge or DB-backed token bucket) to prevent brute-force code guessing and booking spam.
- **Secrets & Audit:** `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, and `RESEND_API_KEY` stored exclusively in server environment variables; all sensitive clinic actions logged to `clinic_activity_logs`.
- **Compliance Note:** COAX V1 implements strong technical safeguards (encryption in transit/at rest, RLS, RBAC, audit logging), while formal regional healthcare certifications (e.g., HIPAA BAA, GDPR DPA, DPDP) depend on deployment/operational agreements per launch jurisdiction.

---

## 14. Frontend Architecture

- **App Router Route Groups:**
  - `src/app/(platform)/` — Landing, Owner onboarding, Staff onboarding, `/platform-admin`.
  - `src/app/site/[slug]/(public)/` — Public clinic website & booking flow.
  - `src/app/site/[slug]/(patient)/` — Optional patient portal.
  - `src/app/site/[slug]/(admin)/` — Private `/admin` portal (layout verifies membership + loads role-filtered sidebar navigation + clinic switcher for Owners/Managers).
- **UI & Forms:** React Server Components for data loading; Tailwind CSS for styling; lightweight client components for interactive forms, calendar slot picker, and modals, using Zod schemas shared between client and server.
- **No extra UI/state libraries** needed beyond React, Next.js, Tailwind CSS, and Zod **[PROPOSED]**.

---

## 15. Email and Notification Architecture

Powered by **Resend** (`src/modules/notifications/`), keeping PII minimal (no clinical notes or medical conditions in emails):
- **Auth & Staff:** Email verification & password reset (Supabase Auth SMTP), Staff registration invite email (contains clinic name, bound role, one-time code/link).
- **Booking Lifecycle:** Request received, Appointment confirmed (date/time in clinic timezone, dentist name, clinic address), Cancelled / Rescheduled notification, and Upcoming appointment reminder (24h prior via scheduled cron).
- **Dentist & Subscription:** Leave/schedule request decision email; Trial expiring reminder & payment receipt/failure alerts.

---

## 16. Testing Architecture

Using **Vitest**, **Playwright**, and **ESLint**:
- **ESLint:** Strict TypeScript & Next.js rules enforced in CI on every PR.
- **Vitest (Unit & Integration):**
  - Zod schema validation, RBAC permission matrix evaluation, slot-calculation logic across timezones, Razorpay tier-pricing calculations.
  - **Multi-Tenant RLS Integration Tests:** Automated tests against local/test Supabase PostgreSQL verifying that User A (Clinic A) receives 0 rows / permission denied when querying Clinic B, and Receptionist/Platform Admin cannot read `clinical_visits`.
- **Playwright (E2E):**
  - Owner onboarding → trial → clinic creation → 6th clinic blocked.
  - Staff code generation → staff onboarding → role-restricted `/admin` access.
  - Public website → instant booking (including concurrent double-booking attempt) & approval-based booking.
  - Optional patient portal → view & cancel appointment.

---

## 17. Deployment and Infrastructure Architecture

- **Hosting:** **Cloudflare Workers** (Next.js app via `@opennextjs/cloudflare` + Middleware + hourly Cron Trigger for 24h reminders) + **Supabase** (Managed PostgreSQL, Auth, Storage) + **GitHub** (source & CI).
- **Environments:** Local (`supabase start` + `.env.local`; Worker preview via `.dev.vars`), Staging (Cloudflare Workers staging + staging Supabase project), Production (Cloudflare Workers + production Supabase project with automated daily backups).
- **Migrations (for Stage 4):** Managed via Supabase CLI SQL migrations (`supabase/migrations/`), reviewed in Git PRs before applying to production.
- **DNS:** Wildcard domain `*.coax.com` routed through Cloudflare to the Worker so new clinic subdomains work automatically without per-clinic DNS changes.

---

## 18. Recommended Project Folder Structure

```text
coax/
├── supabase/
│   ├── migrations/              # SQL schema & RLS policies (Stage 4)
│   └── seed.sql
├── src/
│   ├── app/
│   │   ├── (platform)/          # app.coax.com: owner/staff onboarding, /platform-admin
│   │   ├── site/[slug]/
│   │   │   ├── (public)/        # *.coax.com public website & booking
│   │   │   ├── (patient)/       # optional patient portal
│   │   │   └── (admin)/         # private clinic admin portal
│   │   └── api/                 # webhooks (razorpay), auth callback, cron
│   ├── modules/                 # Modular monolith domain logic
│   │   ├── auth/
│   │   ├── subscriptions/
│   │   ├── clinics/
│   │   ├── website/
│   │   ├── staff/
│   │   ├── patients/
│   │   ├── appointments/
│   │   ├── clinical-records/
│   │   ├── dashboard/
│   │   ├── notifications/
│   │   └── platform-admin/
│   ├── lib/
│   │   ├── supabase/            # server, client, admin clients
│   │   ├── auth/                # withClinicAuth, RBAC matrix
│   │   ├── razorpay/            # Razorpay client & signature verification
│   │   ├── resend/              # Resend email client
│   │   └── validation/          # Shared Zod helpers
│   ├── components/              # Shared Tailwind UI primitives
│   └── middleware.ts            # Subdomain rewrite + Supabase session refresh
├── tests/
│   ├── unit/                    # Vitest unit tests
│   ├── integration/             # Vitest + RLS isolation tests
│   └── e2e/                     # Playwright E2E suites
├── coax-v1.md
├── COAX-V1-PRD.md
└── COAX-V1-ARCHITECTURE.md
```

---

## 19. Key Technical Decisions and Rationale

1. **Shared PostgreSQL + RLS over separate schemas per clinic:** Eliminates migration fan-out across thousands of schemas, keeps solo-developer maintenance simple, and enforces isolation at the database engine level.
2. **PostgreSQL `EXCLUDE USING gist` for double-booking prevention:** Guarantees race-condition-free scheduling atomically in the database without external locking infrastructure (e.g., Redis).
3. **Subdomain routing via Next.js Middleware:** Gives every clinic `<slug>.coax.com` on a single Cloudflare Workers deployment using wildcard DNS.
4. **Separate Server Actions for Owner vs. Staff onboarding:** Enforces the product rule that staff codes can never elevate to Owner or create clinics.

---

## 20. Stage 3 Approved Decisions & Sign-Off

All Stage 3 technical decisions have been reviewed and approved by the project owner:

1. **Mid-Cycle Razorpay Upgrade Flow [APPROVED]:** One-time Razorpay checkout for the tier difference + update the subscription plan for the next renewal cycle (preserving the current billing date).
2. **Appointment Reminder Timing [APPROVED]:** Single email reminder **24 hours before** the appointment via Cloudflare Cron Trigger + Resend.
3. **Rate-Limiting Storage [APPROVED]:** Lightweight PostgreSQL rate-limit table (no Redis/Upstash added to the stack).
4. **Stage 3 Sign-Off [APPROVED]:** `COAX-V1-ARCHITECTURE.md` is locked in as the blueprint for Stage 4. Implementation will begin on explicit owner go-ahead.
