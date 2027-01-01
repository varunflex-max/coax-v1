---
name: coax-v1
description: Authoritative reference for the COAX V1 dental clinic management SaaS. Load this before any COAX task — requirements, PRD, architecture, or implementation — to keep product scope, the nine roles, account workflows, approved pricing, multi-tenancy, and the approved technology stack consistent.
---

# COAX V1 — Project Reference

**Status:** Source of truth for all COAX V1 work.
**Derived from:** the approved *COAX V1 Project Overview & Understanding*.
**Rule:** this document describes what has been approved. It does not invent anything. Anything marked **[OPEN]** is undecided and must be confirmed by the project owner before it is built on.

---

## 0. How an AI agent must use this document

1. **Treat this as canonical.** If a request conflicts with this document, say so before acting.
2. **Do not add features.** V1 scope is closed. New ideas go to a backlog, not into the build.
3. **Do not change pricing.** The prices in §5 are approved and fixed.
4. **Do not replace the technology stack** (§7) without an explicit technical justification and owner approval.
5. **Do not assume.** If something is marked **[OPEN]**, ask. Do not silently pick an answer.
6. **Keep the two account workflows separate.** Owner/manager access and staff clinic-code access are different flows and must never be merged (§4).
7. **The clinic is the tenant.** Every query, permission check, and UI route is scoped to a clinic (§6).
8. **Do not skip stages.** Requirements → PRD → architecture → build, each gated by owner approval (§10).

---

## 1. What COAX is

COAX is a **cloud-based, multi-tenant dental clinic management SaaS**. It gives every registered clinic two things:

| Surface | URL pattern | Audience |
|---|---|---|
| Public clinic website | `brightsmile.coax.com` | Patients, public |
| Private management portal | `brightsmile.coax.com/admin` | Clinic staff |

It replaces paper, spreadsheets, WhatsApp threads, and disconnected tools with one organised platform covering the website, patients, appointments, dentists, staff, clinical records, and daily operations.

### 1.1 The name

| Letter | Meaning | In practice |
|---|---|---|
| **C**oordinate | Connect patients, dentists, receptionists, operations | Shared records and schedules instead of separate lists |
| **A**utomate | Reduce repetitive admin work | Booking, approvals, status changes, role-based access |
| **U**nderstand | Give visibility into patients and clinic activity | Dashboard and clinical history |
| **C**ontrol | Centralise control for owners and managers | Multi-clinic switching, staff roles, permissions |

### 1.2 The problem it solves

Small and mid-sized dental clinics typically run on a mix of paper files, spreadsheets, phone calls, messaging apps, and a website built by a separate vendor — or no website at all. The consequences are lost records, double bookings, no-shows, no visibility across branches, and no reliable audit of who saw what.

### 1.3 The promise

One secure, centralised web application that gives a clinic a professional public presence **and** an operational back office, without installing or maintaining software.

### 1.4 Vision vs V1

- **Long-term vision:** a centralised management platform for healthcare clinics generally.
- **V1:** dental clinics only. Do not design or build for other specialities in V1.

---

## 2. V1 modules

Six modules are approved. Each entry states purpose, capabilities, and boundaries.

### A. Clinic Website Management

**Purpose:** Give each clinic a professional public site that generates appointments.

**Patients can:** learn about the clinic, browse treatments and services, view dentist profiles, find contact details, submit appointment requests, and book available appointments where instant booking is enabled.

**Owners/managers can:** customise content, images, branding, fonts, and colour themes.

**Boundaries:**
- One website per clinic, on a `*.coax.com` subdomain (no custom domains in V1).
- Structured/fixed clinic website template with editable sections, images, branding, fonts, and colour themes.
- Clinic owns its uploaded content and data on cancellation/exit.

### B. Patient Management

**Purpose:** One authoritative record per patient, per clinic.

**Authorised users can manage:** patient profiles and contact information, appointment records, medical information and conditions, allergies, treatment history, and clinical visit information.

**Boundaries:**
- Access is governed by role and permission.
- Guest booking is supported without login; an **optional patient account/portal** is supported for patients to view upcoming appointments and cancel/reschedule.

### C. Appointment & Booking Management

**Purpose:** Turn website interest into a scheduled, tracked appointment.

**Two booking methods:**

| Method | How it works |
|---|---|
| **Instant booking** | Patient books an eligible treatment directly, constrained by dentist availability and clinic booking rules. |
| **Approval-based booking** | Patient submits a request; reception or authorised staff review and confirm the dentist and time. |

**Staff can:** manage schedules, cancellations, rescheduling requests, and appointment statuses.

**Boundaries:**
- Clinic-level treatment/service catalogue (name, description, duration, instant-booking eligibility, optional display price) is managed inside Clinic Website / Clinic Settings and used by both the public website and booking engine.
- Resend sends patient booking emails (request received, confirmation, cancellation/reschedule, appointment reminder).
- Each clinic has a configurable timezone.

### D. Dentist & Staff Management

**Purpose:** Control who is in the clinic and what they can do.

**Owners/managers can:** invite staff and assign roles.

**Dentists can:** view their appointments and request schedule changes or leave.

**Authorised staff can:** manage schedules and approve requests.

**Boundaries:**
- Governed by the approved RBAC matrix (§3.1).
- A single user identity can hold multiple roles within a clinic (e.g. Clinic Owner + Dentist).
- A staff member can belong to more than one clinic if invited with a registration code from each clinic (access remains strictly isolated per clinic).

### E. Clinic Operations & Dashboard

**Purpose:** Give owners and managers a live view of the clinic.

**Monitors:** patients, appointments, dentist schedules, staff activities, clinical visits, treatment records, and daily operations.

**Boundaries:**
- "Staff activities" is an activity/audit feed of key clinic actions (e.g. appointments confirmed/cancelled, patient/clinical records updated, schedule requests) plus operational counts (no time-clock/attendance tracking in V1).
- No billing/financial revenue metrics in V1 (no patient billing module).

### F. Clinical Records Management

**Purpose:** Structured, permission-controlled clinical history.

**Authorised users can maintain:** clinical visit records, treatments performed, medical conditions, allergies, and clinical notes.

**Boundaries — confirmed out of V1:**
- Odontogram / tooth charting
- Periodontal charting
- Treatment plans
- Prescriptions / e-prescribing
- Attachments (X-rays, intraoral photos)
- Imaging integration

### Cross-module dependency map

```
Website ──creates──> Appointment request
                          │
                          ├──> Patient record (created or matched)
                          ├──> Dentist availability (from Staff module)
                          └──> Treatment catalogue (Clinic Settings)

Staff & Roles ──gates──> every module (RBAC)
Clinic (tenant) ──scopes──> every record
Clinical Records ──attaches to──> Patient + Appointment + Dentist
Dashboard ──reads from──> Patients, Appointments, Staff, Visits
```

---

## 3. The nine roles

| # | Role | Side | Responsibility (as approved) |
|---|---|---|---|
| 1 | **Clinic Owner** | Owner/manager | Owns the account and controls registered clinics. |
| 2 | **Clinic Manager** | Owner/manager | Manages authorised clinic operations and staff activities. |
| 3 | **Receptionist / Front Desk Staff** | Staff | Manages patients, appointment requests, and scheduling. |
| 4 | **Dentist** | Staff | Manages appointments and clinical visit records. |
| 5 | **Dental Assistant** | Staff | Performs assigned clinic-support activities. |
| 6 | **Dental Nurse** | Staff | Performs assigned nursing and patient-support activities. |
| 7 | **Dental Hygienist** | Staff | Performs assigned hygiene-related activities. |
| 8 | **Patient** | External | Visits clinic websites and interacts with appointment booking. |
| 9 | **COAX Platform Administrator** | Platform | Manages the overall SaaS platform and registered clinics. |

### 3.1 Approved RBAC & Platform Admin Scope

- **Clinic Owner:** Full access to registered clinics, including subscription/billing management and clinic deletion.
- **Clinic Manager:** Full clinic operations access (patients, appointments, staff, website, dashboard) except subscription billing and clinic deletion.
- **Receptionist / Front Desk Staff:** Manages patients, appointment requests, booking confirmations, cancellations/reschedules, and scheduling; no access to clinical notes.
- **Dentist:** Manages own schedule and leave requests, views appointments, and manages clinical visit records, treatments performed, medical conditions, allergies, and clinical notes for assigned patients.
- **Dental Assistant / Dental Nurse / Dental Hygienist:** Views clinic schedule and patient profiles (including allergies and medical conditions), assists with clinical notes if permitted by clinic policy; no access to website settings, staff management, or subscription billing.
- **Patient:** Public website access, guest booking, and optional patient account/portal to view upcoming appointments and cancel/reschedule.
- **COAX Platform Administrator:** Dedicated `/platform-admin` portal to view registered clinics/accounts, view subscription status, and suspend/reactivate clinics. **Cannot** view private patient clinical records.

---

## 4. Account workflows

These two workflows are **separate by design** and must remain separate in navigation, authentication context, and data access. (Both use Supabase Auth under the hood for identity, while keeping onboarding, clinic-creation, and code-joining flows distinct.)

### 4.1 Owner / manager workflow

1. Open the clinic admin portal.
2. Log in or create an account.
3. Choose a subscription: 7-day free trial, 1-month, or 6-month.
4. Register one or more clinics under the account (up to 5 clinics max).
5. Select a particular clinic.
6. Access and manage that clinic's patients, staff, appointments, website, and operations according to permissions.

One owner/manager account can manage multiple registered clinics.

### 4.2 Staff workflow

1. Open the admin portal.
2. Log in or create an account.
3. Receive a **single-use, expiring (e.g. 7-day), revocable/regeneratable registration code** generated by a Clinic Owner/Manager, which **binds the staff member to a specific role** at that clinic.
4. Enter the registration code to join that clinic with the bound role.
5. Access and manage patient information and operations permitted by the assigned role.

Staff access is bound to the clinic(s) they joined via registration code. A staff member may belong to multiple clinics if invited separately by each clinic, with data strictly isolated per clinic.

### 4.3 Patient workflow

1. Land on `clinic.coax.com`.
2. Browse treatments, dentists, contact details.
3. Choose a treatment and request or book an appointment (guest booking, or optionally sign in to a patient account/portal to view upcoming appointments and cancel/reschedule).
4. Receive email confirmation/updates via Resend.

### 4.4 Tenant model

The **clinic is the tenant**. An owner account is authorised across the clinics it registers. A staff account is authorised only for the clinic it joined. Patient, appointment, staff, and clinical data must never cross clinic boundaries.

---

## 5. Subscription and pricing — APPROVED, DO NOT CHANGE

### 5.1 Plans

| Plan | Duration | Clinics | Price |
|---|---|---:|---:|
| Free trial | 7 days | 1 | $0 |
| Monthly | 1 month | 1 | $59 |
| Monthly | 1 month | 2 | $79 |
| Monthly | 1 month | 3 | $99 |
| Monthly | 1 month | 4–5 | $110 |
| Six-month | 6 months | 1 | $329 |
| Six-month | 6 months | 2–5 | $399 |

### 5.2 Business rules — approved

- Pricing is by **number of registered clinics**, not by provider, chair, or user count.
- **Hard maximum of 5 clinics** per owner/manager account in V1 (6th clinic blocked with a prompt to contact support or use a second account).
- Automated subscription billing in **USD** via **Razorpay** (international USD payments enabled).
- **6-month plans** ($329 / $399) are billed as a **single upfront payment** with **manual renewal** via Razorpay Orders in V1 *(automatic renewal via Razorpay Subscriptions API deferred post-V1)*.
- **7-day free trial:** covers **1 clinic**, requires **no payment method upfront**; on expiry without subscribing, the clinic portal and public website are **locked (suspended)** while all clinic data is **retained**.
- **Mid-cycle clinic changes:** adding a clinic that crosses a pricing tier requires **upgrading and paying the difference immediately**; removing a clinic takes effect at the **next billing cycle** (no mid-cycle refund).

---

## 6. Multi-tenancy and data isolation

**Requirement, not suggestion:**

- All clinics share one application instance and a **shared PostgreSQL database** with strict `clinic_id` scoping and **PostgreSQL Row Level Security (RLS)** on every tenant table.
- Each clinic has a **logically isolated** environment.
- Patient information, appointments, staff records, clinical records, and other private data must remain isolated between clinics.
- Users must only access information permitted by their assigned role **and** their clinic authorisation.
- Clinic-level isolation must hold at the data layer (RLS), not only in the UI.

---

## 7. Approved technology stack — DO NOT REPLACE

| Layer | Approved |
|---|---|
| Languages | HTML5, CSS3, JavaScript, TypeScript, SQL |
| Frontend | React, Next.js, Tailwind CSS |
| Backend | Node.js, Next.js Server-Side APIs and Server Functions |
| Database | PostgreSQL via Supabase |
| Auth | Supabase Auth |
| Validation | Zod |
| Email | Resend |
| Billing | Razorpay (owner-approved addition for USD subscription billing) |
| Editor / VCS | VS Code, Git, GitHub |
| Testing | Vitest, Playwright, ESLint |
| Hosting | Cloudflare Workers, Supabase |

**Architecture:** modular monolith · single main codebase · multi-tenant SaaS · role-based access control · clinic-level data isolation.

### Development principles

1. Keep the application simple and easy to use.
2. Prioritise security and patient data protection.
3. Maintain strict clinic-level data isolation.
4. Follow role-based access permissions.
5. Prefer free and open-source technologies where practical.
6. Avoid unnecessary frameworks, services, and dependencies.
7. Keep the architecture maintainable by a solo developer.
8. No microservices in V1.
9. Do not replace approved technologies without a technical reason.
10. Do not expand or change the approved V1 feature scope.

---

## 8. Out of scope for V1

Confirmed or strongly implied by the approved documents. Treat as excluded unless the owner explicitly adds them:

- Patient billing, invoicing, payments, receipts
- Insurance claims, eligibility, ERA
- Imaging / X-ray capture, storage, or viewing
- Odontogram, periodontal charting, treatment plans
- Prescriptions / e-prescribing
- Lab work and inventory management
- SMS / WhatsApp messaging
- Native mobile apps
- Public API and third-party integrations
- Custom domains
- AI features
- Multi-language and multi-currency UI
- Non-dental specialities

---

## 9. Resolved decisions (Q1–Q19)

All 19 Stage 2 open questions were answered and locked in by the project owner:

| ID | Topic | Approved Decision |
|---|---|---|
| Q1 | Subscription billing | Automated via **Razorpay** (approved addition to stack). |
| Q2 | Max clinics per account | **5 clinics** is the hard maximum in V1. |
| Q3 | 6-month billing | Single upfront payment ($329 / $399) with **manual renewal** via Razorpay Orders in V1 *(auto-renewal deferred post-V1)*. |
| Q4 | 7-day free trial | **1 clinic**, no payment method upfront; on expiry without subscribing, portal & public site are **locked/suspended** while data is **retained**. |
| Q5 | Mid-cycle clinic changes | Adding a clinic that crosses a tier charges the difference **immediately**; removing a clinic takes effect at the **next billing cycle** (no refund). |
| Q6 | Staff registration code | **Role-bound** (assigned by Owner/Manager), **single-use**, **expiring** (e.g. 7 days), and **revocable/regeneratable**. |
| Q7 | Account types & multi-role | Same underlying **Supabase Auth** identity with separate onboarding flows; a user **can hold multiple roles** within a clinic (e.g. Clinic Owner + Dentist). |
| Q8 | Multi-clinic staff | **Yes**, a staff member can belong to multiple clinics if invited with a code from each, with strictly isolated per-clinic access. |
| Q9 | RBAC matrix | Standard dental clinic RBAC (§3.1). |
| Q10 | Treatment catalogue | Clinic-level catalogue (name, description, duration, instant-booking eligibility, optional display price) managed in **Clinic Website / Clinic Settings**, shared by website and booking. |
| Q11 | Clinical records boundary | Structured visit records, treatments performed, medical conditions, allergies, and clinical notes **only** (no charting, plans, prescriptions, or X-ray attachments in V1). |
| Q12 | Patient accounts & portal | Guest booking supported, plus an **optional patient account/portal** to view upcoming appointments and cancel/reschedule. |
| Q13 | Resend email scope | **Both** account/staff emails (verification, reset, invites) **and** patient booking emails (request received, confirmation, cancellation/reschedule, reminder). |
| Q14 | Dashboard "staff activities" | **Activity/audit feed** of key clinic actions plus operational counts (no time-clock/attendance). |
| Q15 | Clinic website model | **Structured/fixed template** with editable sections, images, branding, fonts, and colour themes on `*.coax.com` subdomains only; clinic owns its uploaded content/data. |
| Q16 | Tenant isolation model | **Shared PostgreSQL database** with `clinic_id` scoping and strict **RLS** on every tenant table. |
| Q17 | Platform Administrator | Dedicated **`/platform-admin`** portal to view clinics/accounts, view subscription status, and suspend/reactivate clinics (no viewing of private patient clinical records). |
| Q18 | Launch market & region | **US, UK, Canada (excl. Quebec), Australia, New Zealand, Ireland, India, South Africa, Netherlands, Sweden, Norway, Denmark, Finland, Germany**. |
| Q19 | Language & currency | **English-only UI** and **USD-only** subscription billing in V1 (Razorpay international USD enabled; configurable timezone per clinic). |

---

## 10. Stage roadmap and gates

| Stage | Objective | Gate |
|---|---|---|
| 1 — Project understanding | Confirm scope, roles, pricing, stack | ✅ Complete |
| 2 — Product planning & requirements | PRD: modules, functional requirements, roles, workflows, data, business rules, NFRs, acceptance criteria | ✅ Approved ([COAX-V1-PRD.md](file:///c:/Users/sanuv/Desktop/New%20folder/COAX-V1-PRD.md)) |
| 3 — Architecture & technical design | System architecture, schema, multi-tenancy, auth, backend, frontend, security, testing, deployment | ✅ Approved ([COAX-V1-ARCHITECTURE.md](file:///c:/Users/sanuv/Desktop/New%20folder/COAX-V1-ARCHITECTURE.md)) |
| 4 — Implementation | Build | Awaiting owner go-ahead |

**Stage rules:**
- Stage 2 defines **what** COAX must do. No code, no UI design, no schema.
- Stage 3 defines **how** it will be built. No code, no implementation.
- Every requirement must be specific, understandable, and testable.
- Unresolved critical assumptions block the next stage.

---

## 11. Glossary

| Term | Meaning |
|---|---|
| **Tenant** | A clinic. The isolation boundary for all data. |
| **Owner/manager account** | An account that can register and manage one or more clinics. |
| **Staff account** | An account bound to a single clinic via a registration code. |
| **Instant booking** | Patient self-books an eligible treatment against real availability. |
| **Approval-based booking** | Patient requests; staff confirm dentist and time. |
| **RBAC** | Role-Based Access Control — permissions derived from assigned role. |
| **RLS** | Row Level Security — PostgreSQL mechanism for enforcing tenant/role scoping at the database layer. |
| **System of record** | The authoritative source for a given data type. COAX is the system of record for the data it stores. |

---

## 12. One-paragraph summary (for quick context loading)

COAX V1 is a multi-tenant dental clinic SaaS. Each clinic gets a public website at `clinic.coax.com` and a private portal at `/admin`. Six modules: website management, patient management, appointment/booking (instant and approval-based), dentist and staff management, operations dashboard, and clinical records. Nine roles: Clinic Owner, Clinic Manager, Receptionist, Dentist, Dental Assistant, Dental Nurse, Dental Hygienist, Patient, Platform Administrator. Owner/manager and staff onboarding are separate workflows; staff join via a clinic registration code. Pricing is fixed at $59/$79/$99/$110 monthly for 1/2/3/4–5 clinics and $329/$399 for six months, with a 7-day trial. Stack is Next.js/React/Tailwind on Cloudflare Workers, Supabase Postgres/Auth, Zod, Resend, tested with Vitest/Playwright/ESLint, built as a modular monolith with RBAC and clinic-level isolation. Out of scope: billing, claims, imaging, charting, prescriptions, lab, inventory, SMS/WhatsApp, mobile apps, public API, custom domains, AI.
