# COAX V1 — Product Requirements Document (PRD)

**Document Stage:** Stage 2 — Product Planning & Requirements  
**Status:** Draft for Owner Approval (Gate to Stage 3)  
**Canonical Reference:** [coax-v1.md](file:///c:/Users/sanuv/Desktop/New%20folder/coax-v1.md)  
**Target Markets:** United States, United Kingdom, Canada (excluding Quebec), Australia, New Zealand, Ireland, India, South Africa, Netherlands, Sweden, Norway, Denmark, Finland, Germany  
**Language & Currency:** English-only UI · USD-only subscription billing (configurable timezone per clinic)

---

## 1. Product Scope and Objectives

### 1.1 Product Purpose
COAX V1 is a cloud-based, multi-tenant **Dental Clinic Management SaaS** that replaces disconnected tools, manual paperwork, spreadsheets, and ad-hoc messaging with one centralized web application. Each registered clinic receives:
1. A public-facing clinic website at `<clinic-slug>.coax.com`.
2. A private clinic management portal at `<clinic-slug>.coax.com/admin`.

### 1.2 V1 Objectives
- Give dental clinics a professional, customizable online presence that converts visitors into booked or requested appointments.
- Centralize patient profiles, medical conditions, allergies, treatment history, and structured clinical visit records per clinic.
- Support both **instant booking** and **approval-based booking**, plus full appointment lifecycle management.
- Provide strict **clinic-level tenant isolation** and **Role-Based Access Control (RBAC)** across all nine roles.
- Keep **Owner/Manager** multi-clinic onboarding and **Staff** clinic-code onboarding strictly separate.
- Deliver a maintainable, solo-developer-friendly **modular monolith** aligned with the approved technology stack.

---

## 2. Complete Module Breakdown

COAX V1 consists of six core clinic modules, supported by three cross-cutting platform capabilities (Onboarding & Subscriptions, RBAC & Multi-Tenancy, and Platform Administration):

| Module | Primary Responsibility | Primary Users |
|---|---|---|
| **A. Clinic Website Management** | Manage the clinic's public site (`*.coax.com`), branding, editable template sections, dentist showcase, and treatment/service catalogue. | Clinic Owner, Clinic Manager, Patient (public viewer) |
| **B. Patient Management** | Maintain authoritative per-clinic patient profiles, contact details, medical conditions, allergies, appointment links, and optional patient portal access. | Clinic Owner, Clinic Manager, Receptionist, Dentist, Dental Assistant/Nurse/Hygienist, Patient (own upcoming appointments) |
| **C. Appointment & Booking Management** | Handle instant booking, approval-based booking requests, dentist availability matching, rescheduling, cancellations, statuses, and email notifications. | Patient, Receptionist, Dentist, Clinic Manager, Clinic Owner |
| **D. Dentist & Staff Management** | Manage role-bound clinic registration codes, staff membership, role assignments, dentist working schedules, and leave/schedule-change requests. | Clinic Owner, Clinic Manager, Dentist, Receptionist |
| **E. Clinic Operations & Dashboard** | Provide a centralized operational overview of patients, appointments, dentist schedules, clinical visits, and a staff activity/audit feed. | Clinic Owner, Clinic Manager, authorized staff |
| **F. Clinical Records Management** | Maintain structured clinical visit records, treatments performed, medical conditions, allergies, and clinical notes per patient and appointment. | Dentist, Clinic Owner/Manager (per RBAC), Dental Assistant/Nurse/Hygienist (assisted/view per clinic policy) |
| **Cross-Cutting: Accounts, Subscriptions & Multi-Clinic** | Owner/Manager registration, 7-day trial, Razorpay USD subscriptions, clinic registration (1–5 clinics), and clinic switcher; separate Staff code-based registration. | Clinic Owner, Clinic Manager, Staff |
| **Cross-Cutting: Platform Administration** | Dedicated `/platform-admin` portal to monitor registered clinics/accounts, view subscription status, and suspend/reactivate clinics. | COAX Platform Administrator |

---

## 3. Functional Requirements

### 3.1 Module A — Clinic Website Management
- **FR-A1 (Subdomain Provisioning):** Upon clinic registration, the system shall provision a unique public website at `<clinic-slug>.coax.com` and a private portal at `<clinic-slug>.coax.com/admin`.
- **FR-A2 (Structured Template Customization):** Clinic Owners and Clinic Managers shall be able to customize predefined template sections, clinic description, contact information (address, phone, email, hours), uploaded images/logo, typography (fonts), and colour themes.
- **FR-A3 (Treatment & Service Catalogue):** Clinic Owners and Clinic Managers shall manage a clinic-level treatment/service catalogue containing treatment name, description, duration (minutes), instant-booking eligibility flag, and optional display price.
- **FR-A4 (Dentist Profiles Display):** The public website shall display active dentist profiles (name, bio/qualifications, photo) configured by the clinic.
- **FR-A5 (Booking Entry Point):** The public website shall expose a booking flow connected directly to Module C (Appointment & Booking Management) using the clinic's treatment catalogue and dentist availability.
- **FR-A6 (Suspension Behaviour):** When a clinic's trial expires without subscription or the clinic is suspended by a Platform Administrator, the public website and `/admin` portal shall be locked/suspended while retaining all stored data.

### 3.2 Module B — Patient Management
- **FR-B1 (Patient Profiles):** Authorized clinic staff shall be able to create, view, search, and update patient profiles (full name, email, phone, date of birth, address, emergency contact) scoped strictly to the active clinic.
- **FR-B2 (Medical Conditions & Allergies):** Authorized users shall be able to record and view structured patient medical conditions and allergies on the patient profile.
- **FR-B3 (Patient History View):** Authorized users shall be able to view a patient's appointment history, treatment history, and clinical visit records from the patient profile, filtered by their role permissions.
- **FR-B4 (Guest Booking Record Creation/Matching):** When a guest patient books or requests an appointment on `<clinic>.coax.com`, the system shall create or match a clinic-scoped patient record using the submitted contact details.
- **FR-B5 (Optional Patient Account & Portal):** Patients shall be able to book as guests without an account, or optionally create/sign in to a patient account to view their upcoming appointments and submit cancel/reschedule actions.

### 3.3 Module C — Appointment & Booking Management
- **FR-C1 (Instant Booking):** For treatments marked eligible for instant booking, the system shall compute available time slots based on the clinic's timezone, treatment duration, and dentist availability, allowing patients to book directly without manual approval.
- **FR-C2 (Approval-Based Booking):** For treatments requiring approval (or general requests), patients shall submit an appointment request (preferred treatment, date/time window, optional dentist preference, contact details). Authorized staff (Receptionist, Manager, Owner) shall review, assign a dentist and exact time slot, and confirm or decline the request.
- **FR-C3 (Double-Booking Prevention):** The system shall prevent two active appointments from overlapping for the same dentist at the same time within a clinic.
- **FR-C4 (Appointment Lifecycle & Statuses):** Authorized staff shall be able to update appointment statuses (e.g., `Requested`, `Confirmed`, `Checked In`, `Completed`, `Cancelled`, `No-Show`, `Rescheduled`) and manage cancellations or rescheduling requests.
- **FR-C5 (Email Notifications via Resend):** The system shall send transactional emails via Resend for: booking request received, appointment confirmed, appointment cancelled/rescheduled, and upcoming appointment reminders.

### 3.4 Module D — Dentist & Staff Management
- **FR-D1 (Role-Bound Registration Codes):** Clinic Owners and Clinic Managers shall be able to generate a single-use, expiring (e.g., 7-day) registration code bound to a specific staff role for a specific clinic, and revoke or regenerate unused codes.
- **FR-D2 (Staff Onboarding via Code):** Staff members shall join a clinic by entering a valid registration code in the staff onboarding flow; the system shall validate expiry, single-use status, and clinic binding, then assign the bound role.
- **FR-D3 (Multi-Role & Multi-Clinic Staff Support):** A single user identity shall be able to hold multiple roles within a clinic (e.g., Clinic Owner + Dentist) and belong to multiple clinics if invited via separate clinic codes, with permissions evaluated per active clinic.
- **FR-D4 (Dentist Schedules & Availability):** Dentists and authorized staff shall be able to configure dentist working hours/availability per clinic (in the clinic's timezone).
- **FR-D5 (Schedule Change & Leave Requests):** Dentists shall be able to view their assigned appointments and submit schedule-change or leave requests; Clinic Owners, Clinic Managers, and Receptionists (as authorized) shall be able to approve or reject those requests.

### 3.5 Module E — Clinic Operations & Dashboard
- **FR-E1 (Operational Dashboard):** The `/admin` dashboard shall display live clinic-scoped operational metrics: today's and upcoming appointments, pending booking requests, patient counts, active dentist schedules, and clinical visit counts.
- **FR-E2 (Staff Activity / Audit Feed):** The dashboard shall display a chronological activity/audit feed of key clinic actions (e.g., appointment confirmed/cancelled, patient or clinical record created/updated, schedule request submitted/approved, website updated).
- **FR-E3 (Multi-Clinic Context Switching):** Clinic Owners and Clinic Managers with multiple clinics shall be able to switch between their registered clinics from the admin portal, immediately scoping all dashboard data, patients, appointments, staff, and website settings to the selected clinic.

### 3.6 Module F — Clinical Records Management
- **FR-F1 (Clinical Visit Records):** Authorized clinical users (Dentist, and Clinic Owner/Manager per RBAC) shall be able to create and update structured clinical visit records linked to a patient, appointment, and treating dentist.
- **FR-F2 (Structured Clinical Fields):** Each clinical visit record shall capture visit date/time, treatments performed (from the clinic catalogue or structured entry), updated medical conditions, allergies, and clinical notes.
- **FR-F3 (Role-Restricted Clinical Access):** Receptionists shall have **no access** to clinical notes; Dental Assistants, Dental Nurses, and Dental Hygienists shall view patient profiles (including allergies and medical conditions) and assist with clinical notes only as permitted by clinic policy.
- **FR-F4 (V1 Clinical Scope Boundary):** Clinical Records Management shall exclude odontogram/tooth charting, periodontal charting, formal treatment plans, e-prescribing, and X-ray/imaging file attachments.

### 3.7 Cross-Cutting — Subscriptions, Billing & Platform Admin
- **FR-S1 (7-Day Free Trial):** New Owner/Manager accounts shall be able to start a 7-day free trial for **1 clinic** without providing a payment method upfront.
- **FR-S2 (Razorpay USD Subscriptions):** Owners shall be able to subscribe to 1-month ($59 / $79 / $99 / $110) or 6-month ($329 / $399, single upfront payment) plans in USD via Razorpay Orders based on their registered clinic count (1–5). *(V1 uses manual renewal; Razorpay Subscriptions API auto-renewal is deferred post-V1.)*
- **FR-S3 (Clinic Limit Enforcement):** The system shall enforce a hard maximum of **5 clinics** per Owner/Manager account; attempting to register a 6th clinic shall be blocked with guidance to contact support or use a separate account.
- **FR-S4 (Mid-Cycle Clinic Changes):** Adding a clinic that crosses a pricing tier shall require immediate payment of the tier difference via Razorpay before activation; removing a clinic shall take effect at the next billing cycle with no mid-cycle refund.
- **FR-P1 (Platform Admin Portal):** COAX Platform Administrators shall access `/platform-admin` to view registered clinics and owner accounts, inspect subscription/trial statuses, and suspend or reactivate clinics. Platform Administrators shall **not** have access to private patient clinical records.

---

## 4. User Roles and Permission Requirements

### 4.1 Role Definitions

| # | Role | Category | Core Responsibility |
|---|---|---|---|
| 1 | **Clinic Owner** | Owner/Manager | Owns the account, manages Razorpay subscriptions, registers/deletes clinics (max 5), full control over all owned clinics. |
| 2 | **Clinic Manager** | Owner/Manager | Manages authorized clinic operations, staff, website, patients, and appointments; cannot manage billing or delete clinics. |
| 3 | **Receptionist / Front Desk Staff** | Staff | Manages patient profiles, appointment requests, booking confirmations, cancellations/reschedules, and scheduling. |
| 4 | **Dentist** | Staff | Manages own schedule/leave requests, views assigned appointments, and creates/edits clinical visit records and clinical notes. |
| 5 | **Dental Assistant** | Staff | Supports clinic operations, views schedules and patient profiles (including allergies/conditions), assists with clinical notes if permitted. |
| 6 | **Dental Nurse** | Staff | Supports nursing/patient care, views schedules and patient profiles (including allergies/conditions), assists with clinical notes if permitted. |
| 7 | **Dental Hygienist** | Staff | Performs hygiene-related support, views schedules and patient profiles (including allergies/conditions), assists with clinical notes if permitted. |
| 8 | **Patient** | External | Browses clinic website, books/requests appointments (guest or optional account), views own upcoming appointments and cancels/reschedules if signed in. |
| 9 | **COAX Platform Administrator** | Platform | Manages overall SaaS platform at `/platform-admin`: views clinics/accounts/subscriptions and suspends/reactivates clinics. |

### 4.2 RBAC Permission Matrix

| Capability | Owner | Manager | Receptionist | Dentist | Assistant / Nurse / Hygienist | Patient | Platform Admin |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| Subscription & Razorpay billing | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | View status |
| Register / delete clinic | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | Suspend / reactivate |
| Website & treatment catalogue | ✅ | ✅ | ❌ | ❌ | ❌ | View public | ❌ |
| Generate/revoke staff invite codes | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Manage dentist schedules & leave approvals | ✅ | ✅ | ✅ (schedule) | Own + request leave | View | ❌ | ❌ |
| Patient profiles & contact info | ✅ | ✅ | ✅ | ✅ | View | Own (portal) | ❌ |
| Medical conditions & allergies | ✅ | ✅ | View/Update* | ✅ | View | ❌ | ❌ |
| Appointments (book, confirm, cancel, reschedule) | ✅ | ✅ | ✅ | View own / update status | View | Own (book/cancel/reschedule) | ❌ |
| Clinical visit records & clinical notes | ✅ | ✅ (per policy) | ❌ (No notes) | ✅ | Assist (if permitted) | ❌ | ❌ |
| Operations dashboard & activity feed | ✅ | ✅ | Operational | Own schedule | Operational | ❌ | Platform metrics |

*\*Receptionists may capture basic intake info if configured, but have zero access to clinical notes.*

---

## 5. User Workflows

### 5.1 Owner / Manager Registration, Subscription & Multi-Clinic Workflow (Separate Flow)
1. User opens the owner/manager admin onboarding portal and creates an account or logs in (via Supabase Auth).
2. User chooses a **7-day free trial** (1 clinic, no card required) or a **paid USD plan** (1-month or 6-month via Razorpay).
3. User registers their first clinic (name, subdomain slug `<slug>.coax.com`, timezone, contact details) and, if on a paid plan, may register up to **5 clinics** total.
4. User selects a clinic from the clinic switcher to manage its website, staff, patients, appointments, and dashboard.
5. If adding a clinic crosses a pricing tier, user completes the immediate Razorpay upgrade payment before the new clinic becomes active.

### 5.2 Staff Registration & Clinic-Code Joining Workflow (Separate Flow)
1. Clinic Owner or Manager generates a **role-bound, single-use, expiring** registration code in Staff Management and sends it (or triggers an invite email via Resend).
2. Staff member opens the **staff onboarding portal** (distinct from owner clinic-creation flow), logs in or creates an account, and enters the registration code.
3. System validates the code (exists, unused, not expired, not revoked), binds the staff member to that clinic with the pre-assigned role, and marks the code as used.
4. Staff member is directed to `<clinic>.coax.com/admin` with permissions scoped strictly to their assigned role(s) in that clinic.

### 5.3 Patient Booking & Optional Portal Workflow
1. Patient visits `<clinic>.coax.com`, browses clinic info, treatments, and dentist profiles.
2. Patient selects a treatment:
   - **Instant Booking:** Selects an available dentist/time slot, enters contact info (or signs in), and receives immediate confirmation via Resend email.
   - **Approval-Based Booking:** Submits preferred date/time and contact info; receives a "request received" email. Receptionist/staff reviews, assigns dentist/time, and confirms (triggering confirmation email).
3. *(Optional)* Patient signs in to the patient portal to view upcoming appointments or cancel/reschedule.

### 5.4 Clinical Visit & Record Workflow
1. Patient arrives and is checked in by Receptionist (`Confirmed` → `Checked In`).
2. Dentist opens the appointment/patient record, reviews medical conditions and allergies, records treatments performed and clinical notes, and marks the visit `Completed`.
3. Action is logged in the clinic's activity feed.

### 5.5 Website Customization Workflow
1. Owner/Manager opens Clinic Website Management in `/admin`.
2. Edits template sections, branding (logo, colours, fonts), dentist profiles, and treatment catalogue (including instant-booking eligibility and duration).
3. Publishes changes immediately to `<clinic>.coax.com`.

### 5.6 Platform Administrator Workflow
1. Platform Admin logs in to `/platform-admin`.
2. Views list of registered clinics, owner accounts, and subscription/trial status.
3. Suspends or reactivates a clinic if required (e.g., policy violation or billing/abuse issue), without viewing any private patient clinical data.

---

## 6. Business Rules

1. **Approved Pricing (Immutable):**
   - **7-day Free Trial:** $0, 1 clinic max, no payment method upfront; locks portal & public site on expiry while retaining data.
   - **1-Month Subscription (USD):** 1 clinic = **$59** · 2 clinics = **$79** · 3 clinics = **$99** · 4–5 clinics = **$110**.
   - **6-Month Subscription (USD):** 1 clinic = **$329** · 2–5 clinics = **$399** (single upfront payment, manual renewal in V1; auto-renewal deferred post-V1).
2. **5-Clinic Hard Cap:** One Owner/Manager account cannot exceed 5 registered clinics in V1.
3. **Mid-Cycle Tier Changes:** Upgrades that cross a clinic tier charge the difference immediately; downgrades take effect at the next billing cycle (no mid-cycle refunds).
4. **Tenant Isolation:** Every clinic record, patient, appointment, staff membership, website config, and clinical note is strictly scoped to a single `clinic_id` and enforced at the database layer (RLS).
5. **Workflow Separation:** Owner/Manager clinic registration and Staff code-based joining must remain separate onboarding paths; a staff code can never grant Owner privileges.
6. **Code Security:** Staff registration codes are single-use, role-bound, time-limited, and revocable.
7. **Scheduling Integrity:** No overlapping active appointments for the same dentist; all slot calculations respect the clinic's configured timezone.
8. **Clinical Privacy:** Receptionists cannot read or write clinical notes; Platform Administrators cannot read patient clinical records.

---

## 7. Data Requirements (Conceptual Entities & Relationships)

*(No database schema or SQL DDL is defined in Stage 2; this section defines logical data needs.)*

- **User Account:** Identity (Supabase Auth), full name, email, phone, account status.
- **Owner Subscription:** Owner user reference, Razorpay customer/subscription IDs, plan type (`trial`, `monthly`, `six_month`), clinic tier limit (1–5), status (`trialing`, `active`, `past_due`, `suspended`, `cancelled`), current period start/end.
- **Clinic (Tenant):** Unique ID, owner account reference, clinic name, unique subdomain slug, timezone, contact info, subscription/operational status (`active`, `suspended`, `locked`).
- **Clinic Membership & Roles:** Links User Account ↔ Clinic, one or more assigned roles (`owner`, `manager`, `receptionist`, `dentist`, `assistant`, `nurse`, `hygienist`), active status.
- **Staff Registration Code:** Clinic reference, bound role, unique code hash/token, expiration timestamp, single-use status (`unused`, `used`, `revoked`), created-by user, used-by user.
- **Clinic Website Configuration:** Clinic reference, template section content, logo/images, colour theme, font selection, published state.
- **Treatment / Service Catalogue:** Clinic reference, name, description, duration (minutes), instant-booking eligible (boolean), optional display price, active flag.
- **Dentist Schedule & Leave Request:** Clinic reference, dentist membership reference, recurring weekly availability windows, leave/schedule-change requests (start/end, reason, status: `pending`, `approved`, `rejected`).
- **Patient:** Clinic reference, optional linked patient User Account, full name, email, phone, DOB, address, emergency contact, medical conditions, allergies.
- **Appointment:** Clinic reference, patient reference, treatment reference, dentist reference (nullable until assigned for approval-based), booking type (`instant`, `approval`), start/end timestamps, status, patient notes/reason.
- **Clinical Visit Record:** Clinic reference, appointment reference, patient reference, dentist reference, visit timestamp, treatments performed, clinical notes, updated conditions/allergies snapshot.
- **Clinic Activity / Audit Log:** Clinic reference, actor user reference, action type, target entity type/ID, summary metadata, timestamp.

---

## 8. Non-Functional Requirements

- **Security & Patient Data Protection:** HTTPS everywhere; Supabase Auth session security; strict server-side Zod input validation; no sensitive clinical data exposed in URLs, client logs, or unauthorized API responses.
- **Tenant Isolation:** Shared PostgreSQL database with mandatory `clinic_id` scoping and strict **PostgreSQL Row Level Security (RLS)** on every tenant-scoped table so cross-clinic access is impossible even if application logic has a bug.
- **Performance:** Public clinic websites and `/admin` dashboard pages should load rapidly (server-rendered/cached where safe for public sites; indexed queries for appointments and patient search).
- **Reliability:** Transactional integrity for appointment slot booking (preventing race-condition double bookings) and idempotent Razorpay webhook handling for subscription state changes.
- **Maintainability:** Clean modular monolith structure in a single Next.js/TypeScript codebase, readable by a solo developer, with automated linting (ESLint), unit/integration tests (Vitest), and E2E tests (Playwright).
- **Scalability:** Multi-tenant data model and stateless Next.js serverless/edge-ready architecture capable of scaling to many clinics without per-tenant infrastructure provisioning.
- **Usability:** Clean, intuitive English-only UI usable by non-technical clinic receptionists and dentists with minimal training.

---

## 9. Feature Dependencies

```
Razorpay Subscription / 7-Day Trial ──gates──> Clinic Activation (public site + /admin)
Clinic (Tenant) ──scopes──> Website, Staff, Treatments, Patients, Appointments, Clinical Records, Dashboard
Staff Registration Codes ──populates──> Clinic Memberships & Roles ──gates──> All /admin Modules (RBAC)
Website & Treatment Catalogue + Dentist Availability ──feeds──> Instant & Approval Booking
Booking (Appointment) + Patient Profile ──links to──> Clinical Visit Records
All Clinic Mutations ──emit to──> Activity / Audit Log ──displayed on──> Operations Dashboard
Resend ──triggered by──> Auth/Staff Invites + Booking Lifecycle Events
```

---

## 10. Acceptance Criteria

1. **Tenant Isolation:** Logging in as a staff member or owner of Clinic A cannot read, search, or mutate any patient, appointment, staff, or clinical record belonging to Clinic B (verified at both API and RLS levels).
2. **Separate Onboarding:** An Owner/Manager can sign up, start a 7-day trial, and register a clinic; a Staff member can sign up using a role-bound registration code and join only that clinic with that exact role, unable to create clinics or elevate to Owner.
3. **Subscription & Limits:** Registering a 6th clinic is blocked; upgrading from 1 to 2 clinics mid-cycle prompts immediate Razorpay tier-difference payment; an expired trial locks both `<slug>.coax.com` and `<slug>.coax.com/admin` while preserving data.
4. **Dual Booking Flows:** Instant-eligible treatments show real available slots and confirm immediately without double-booking; approval-based treatments create a `Requested` appointment until Receptionist/Manager/Owner confirms it; Resend emails fire on each state change.
5. **Optional Patient Portal:** A patient can book as a guest without an account, and can also optionally sign in to view upcoming appointments and cancel/reschedule.
6. **Clinical Privacy & RBAC:** Dentists can create/edit clinical notes; Receptionists can manage patients and appointments but receive an authorization error if attempting to access clinical notes; Platform Admins can suspend/reactivate clinics at `/platform-admin` but cannot access clinical records.
7. **Multi-Clinic Switching:** An Owner with 2+ clinics can switch between them in `/admin`, and every module updates to reflect only the selected clinic's data.

---

## 11. Out-of-Scope Items (Confirmed Excluded from V1)

- Patient billing, invoicing, payment collection, and receipts
- Insurance claims, eligibility checks, and ERA
- Dental imaging / X-ray capture, storage, or viewing
- Odontogram / tooth charting, periodontal charting, and formal treatment plans
- Prescriptions / e-prescribing
- Lab work and inventory management
- SMS / WhatsApp messaging
- Native mobile applications
- Public API and third-party integrations (other than approved Supabase, Resend, Razorpay, Cloudflare Workers)
- Custom domains (`*.coax.com` subdomains only)
- AI features
- Multi-language UI and multi-currency billing (English & USD only)
- Non-dental healthcare specialities

---

## 12. Open Questions Requiring Approval

All 19 Stage 2 product questions (`Q1–Q19`) have been answered and locked in by the project owner (documented in [coax-v1.md](file:///c:/Users/sanuv/Desktop/New%20folder/coax-v1.md)).

**Stage 2 Gate:** Please review this PRD and confirm your explicit approval before proceeding to **Stage 3 — System Architecture & Technical Design**.
