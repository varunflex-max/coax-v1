# COAX V1 — Plain-English Workflow Architecture (Unified Edition)

> **Version:** 1.2 (Black & White Print Edition) — 27 December 2026  
> **Basis:** Combines the **COAX V1 Plain-English Workflow Architecture (v1.1)**, all **14 approved architecture & usability decisions**, **48-hour pending booking auto-expiry**, and **PDF-only post-expiry data export**.  
> **Scope note:** Describes the approved COAX V1 architecture and expected behaviour. Live deployment and external sandbox verification remain separate release checks.

---

## How to Use This Guide

This document explains how **COAX V1** works in everyday language. Each diagram shows the exact order of steps and decisions; the short notes explain what matters for clinic staff, patients, and developers.

### How to Read the Diagrams

| Shape | Meaning |
|---|---|
| **Rounded oval** | Where a workflow starts or finishes |
| **Rectangle** | An action performed by a person or by COAX |
| **Diamond** | A yes/no question that chooses the next path |
| **Cylinder** | Information saved in the COAX database |
| **Dashed box** | An external service (Razorpay or Resend email) |
| **Arrow label** | The answer or event that moves the workflow forward |

### Key Terms in Plain English

| Term | Plain-English Meaning |
|---|---|
| **Clinic / tenant** | One dental clinic with its own isolated patients, staff, website, appointments, and settings. |
| **Clinic slug** | The short clinic name used in its website address (e.g., `brightsmile`). |
| **Instant booking** | Patient picks an available time slot; COAX rechecks availability and confirms immediately. |
| **Approval request** | Patient requests a preferred time window. No slot is reserved while waiting; auto-expires after 48 hours. |
| **Reschedule request** | Patient asks to move an existing appointment. The original appointment stays confirmed until confirmed otherwise. |
| **Alternative offer** | Clinic proposes another time. Patient has 24 hours (default) to accept; slots are not held while deciding. |
| **Cancellation policy** | Clinic rule (default: 24 hours notice) deciding when patients can cancel directly vs. request staff review. |
| **Permission** | A specific allowed action enforced on the server and database, regardless of job title or hidden UI. |
| **SOAP note** | Clinical visit note structured as Subjective, Objective, Assessment, and Plan. |

---

## 1. Overall COAX Application Architecture

COAX V1 is a **modular monolith** web application shared by multiple dental clinics. Every clinic has strictly isolated data using **Supabase Postgres + Row-Level Security (RLS)** and runs on **Cloudflare Workers**.

- **Primary URL:** `brightsmile.coax.com` (subdomain)
- **Fallback URL:** `coax.com/site/brightsmile` (path-based)
- Both formats resolve to the **exact same clinic ID** before any data is loaded. API routes always remain at `/api/*`.

### 1.1 Request Routing & Session Handling

```mermaid
flowchart TD
  Start(["Incoming request\n(host + path)"]) --> Sub{"Clinic subdomain\nprovided?"}
  Sub -- "Yes" --> ReadSub["Read slug from subdomain\n(brightsmile.coax.com)"]
  Sub -- "No" --> ReadPath["Read slug from path\n(coax.com/site/brightsmile)"]
  ReadSub & ReadPath --> Lookup["Resolve slug to one clinic ID\n(same tenant lookup)"]
  Lookup --> Exists{"Clinic exists\nand is active?"}
  Exists -- "No" --> NotFound["Show clinic not found\nor unavailable"]
  Exists -- "Yes" --> Refresh["Refresh Supabase session cookie\n(when present)"]
  Refresh --> Rewrite["Rewrite subdomain internally to\n/site/{slug}{path}; keep /api at root"]
  Rewrite --> NoCache["Disable shared caching on\nprivate panels & APIs"]
  NoCache --> Authz["Check user, clinic membership,\npermission & tenant boundary"]
  Authz --> DB[("Supabase Postgres\n+ Row-Level Security")]
  DB --> Serve(["Serve authorized page\nor API response"])
```

---

## 2. All User Panels & Navigation

| Panel | Route | Who Uses It | Simple Purpose |
|---|---|---|---|
| **COAX Home** | `/` | Anyone | Explains COAX, pricing, and links to onboarding & example sites. |
| **Owner Onboarding** | `/onboarding/owner` | Clinic Owner | Create/sign in to account, create clinic, start 7-day trial. |
| **Staff Onboarding** | `/onboarding/staff` | Invited Staff | Redeem a single-use join code to join a clinic team. |
| **Public Clinic Site** | `/site/{slug}` | Patients & Visitors | Clinic info, treatments, dentists, and booking links. |
| **Online Booking** | `/site/{slug}/book` | Verified Patients | Request or book an appointment (requires verified email). |
| **Patient Portal** | `/site/{slug}/patient` | Signed-in Patients | View appointments, request reschedule, or cancel per policy. |
| **Clinic Admin** | `/site/{slug}/admin/*` | Clinic Staff | Shared `AdminShell` filtered by permissions. |
| **Platform Admin** | `/platform-admin` | Platform Admin | Clinic directory, verification, and suspension. **Zero patient/clinical data.** |

### Shared AdminShell Sidebar Navigation

```text
/site/{slug}/admin  (Header: Clinic Switcher · Active Role · View Site · Sign Out)
├── Overview
│   └── Dashboard (/admin)                    Operational KPIs & activity
├── Front desk
│   ├── Appointments (/admin/appointments)    Pending, reschedule & late-cancel queues + confirmed day view
│   ├── Patients (/admin/patients)            Patient directory & detail tabs (AllergyAlertBanner pinned)
│   └── Dentist Schedule (/admin/schedules)   Working hours, holidays, leave & conflict checks
├── Clinic setup
│   ├── Staff & Codes (/admin/staff)          Invite codes, job titles & permission profiles
│   ├── Website & Treatments (/admin/website) Guided editor, booking modes & cancellation policy
│   └── Verification (/admin/verification)    Clinic verification status & documents
└── Account
    ├── Subscription & Billing (/admin/billing) Monthly Razorpay plan (Owner only)
    └── Data Export (/admin/export)             PDF summary report during 30-day post-expiry window
```

---

## 3. Onboarding Workflows

### 3.1 Clinic Owner Onboarding (`/onboarding/owner`)

```mermaid
flowchart TD
  Start(["Owner opens\n/onboarding/owner"]) --> SignedIn{"Signed in?"}
  SignedIn -- "No" --> Auth["Sign up or sign in\n(email & password)"]
  Auth --> Ok{"Sign-in\nsucceeds?"}
  Ok -- "No" --> Err["Show sign-in error"] --> Auth
  Ok -- "Yes" --> Form
  SignedIn -- "Yes" --> Form["Enter clinic name,\nURL slug & time zone"]
  Form --> Submit["Validate on server\n& check slug availability"]
  Submit --> Valid{"Valid & unique?"}
  Valid -- "No" --> Fix["Show field error"] --> Form
  Valid -- "Yes" --> DB[("Create clinic, owner membership\n& 7-day free trial")]
  DB --> Done(["Open Clinic Admin\n/site/{slug}/admin"])
```

### 3.2 Staff Onboarding via Join Code (`/onboarding/staff`)

```mermaid
flowchart TD
  Start(["Staff opens\n/onboarding/staff"]) --> Code["Enter invitation /\njoin code"]
  Code --> Check["Server checks validity,\nexpiry & prior use"]
  Check --> Valid{"Code valid?"}
  Valid -- "No" --> Bad["Show invitation error\n(no demo access)"] --> Code
  Valid -- "Yes" --> Signed{"Already signed in?"}
  Signed -- "No" --> SignIn["Sign up / sign in\nwith Supabase Auth"] --> Redeem
  Signed -- "Yes" --> Redeem["Redeem invitation\non server"]
  Redeem --> Ok{"Redeemed?"}
  Ok -- "No" --> RErr["Show redemption error"]
  Ok -- "Yes" --> DB[("Create clinic membership\nwith job title & permissions\n+ mark code used")]
  DB --> Done(["Open Clinic Admin"])
```

---

## 4. Clinic Website, Booking & Patient Portal

### 4.1 Guided Clinic Website Builder (`/admin/website`)
Structured step-by-step editor (not drag-and-drop). Booking mode is set **per treatment** (`Instant booking`, `Approval required`, or `Temporarily unavailable`). Cancellation policy is set at the **clinic level** (default: 24 hours).

```mermaid
flowchart TD
  S(["Open Website &\nBooking Setup"]) --> S1["1. Clinic Info\n& Contact"]
  S1 --> S2["2. Treatments &\nBooking Modes"]
  S2 --> S3["3. Dentists &\nTeam Profiles"]
  S3 --> S4["4. Branding, Fonts,\nColors & Images"]
  S4 --> S5["5. Cancellation Policy\n(default: 24h notice)"]
  S5 --> Pre["Preview Site &\nBooking Flow"]
  Pre --> Pub{"Ready to\npublish?"}
  Pub -- "No" --> Draft["Save as Draft"] --> S1
  Pub -- "Yes" --> Live[("Publish to public\nsite & booking page")]
```

### 4.2 Patient Online Booking (`/site/{slug}/book`)
Patients **must create an account and verify their email** before submitting any booking. Pending approval requests **do not reserve a slot** and **auto-expire after 48 hours** with an email notification.

```mermaid
flowchart TD
  Start(["Patient opens\nbooking page"]) --> Ver{"Signed in &\nemail verified?"}
  Ver -- "No" --> SignUp["Create account / sign in\n& verify email"] --> Ver
  Ver -- "Yes" --> Pick["Choose treatment &\ndate / preferred window"]
  Pick --> Mode{"Treatment\nbooking mode?"}
  Mode -- "Unavailable" --> Unavail["Show unavailable &\nclinic contact info"]
  Mode -- "Approval required" --> Req["Enter preferred window\n(no slot reserved)"]
  Req --> SaveReq[("Save pending request\n(auto-expires in 48h)")]
  SaveReq --> ReqMail["Resend: send request\nreceived email"]:::external
  Mode -- "Instant booking" --> Slots["Load live slots from\neligible dentist schedules"]
  Slots --> Avail{"Slot\navailable?"}
  Avail -- "No" --> Pick
  Avail -- "Yes" --> Confirm["Select slot & submit\nbooking details"]
  Confirm --> Recheck{"Server recheck:\nslot still free?"}
  Recheck -- "No" --> Taken["Ask patient to\npick another time"] --> Slots
  Recheck -- "Yes" --> SaveConf[("Save confirmed appointment\n+ policy snapshot")]
  SaveConf --> ConfMail["Resend: send\nconfirmation email"]:::external
  ReqMail & ConfMail --> Done(["Show status in\nPatient Portal"])
  classDef external stroke-dasharray: 6 4
```

### 4.3 Patient Portal (`/site/{slug}/patient`)
Verified patients see only their own appointments for the selected clinic. They can **request a reschedule** (original stays confirmed while pending) or **cancel** based on the saved clinic cancellation policy.

```mermaid
flowchart TD
  Start(["Patient opens\nPatient Portal"]) --> Slug{"Valid clinic\nslug?"}
  Slug -- "No" --> Missing["Show clinic not found"]
  Slug -- "Yes" --> Auth["Sign in with verified\npatient account"]
  Auth --> Load["Load patient's appointments\n& saved cancellation policy"]
  Load --> Action{"Choose action?"}
  Action -- "Reschedule" --> Pref["Pick preferred alternative\ndate & time window"]
  Pref --> Req[("Create reschedule request;\noriginal stays confirmed")]
  Req --> NotifyR["Notify receptionist"]
  Action -- "Cancel" --> Dead{"Before cancellation\ndeadline?"}
  Dead -- "Yes" --> CancelNow[("Cancel appointment &\nwrite audit log")]
  Dead -- "No" --> LateReq[("Create late-cancel request;\noriginal stays confirmed")]
  LateReq --> NotifyR
  NotifyR & CancelNow --> Done(["Show updated status\nin Patient Portal"])
```

---

## 5. Daily Clinic Operations

### 5.1 Receptionist Queue & Alternative Offers (`/admin/appointments`)
Handles new booking requests (**auto-expire after 48 hours** with a Resend email notification), reschedule requests, and alternative-time offers (24h default acceptance deadline; slots are not held while the patient decides).

```mermaid
flowchart TD
  Start(["Receptionist opens\nAppointments & Requests"]) --> Load["Load pending bookings,\nreschedules & late cancels"]
  Load --> Kind{"Request type?"}
  Kind -- "Decline" --> Dec[("Record decline reason\n& notify patient")]
  Kind -- "New booking /\nReschedule" --> Pick["Choose eligible dentist\n& suitable time"]
  Pick --> InWin{"Within patient's\npreferred window?"}
  InWin -- "No" --> Offer["Send alternative offer(s)\n(24h deadline, slot NOT held)"]
  Offer --> Acc{"Patient accepts\nbefore deadline?"}
  Acc -- "No / Expired" --> Keep["Expire offer;\nkeep original unchanged"]
  Acc -- "Yes" --> Recheck
  InWin -- "Yes" --> Recheck{"Server transaction:\nslot still free?"}
  Recheck -- "No" --> Keep
  Recheck -- "Yes" --> Commit[("Confirm booking or update\nrescheduled appointment\n+ audit log")]
  Commit --> Notify["Resend: notify patient"]:::external
  Dec & Keep & Notify --> Done(["Updated queue &\npatient status"])
  classDef external stroke-dasharray: 6 4
```

### 5.2 Clinic Cancellation Policy & Late-Cancellation Review

```mermaid
flowchart TD
  Start(["Owner/Manager sets\nCancellation Policy\n(default: 24h notice)"]) --> Save[("Save policy version\non clinic & new bookings")]
  Save --> Pat["Patient clicks Cancel\non an appointment"]
  Pat --> Check{"Before stored\ndeadline\n(clinic time zone)?"}
  Check -- "Yes" --> Direct[("Cancel immediately\n+ audit event")]
  Check -- "No" --> Late[("Create late-cancel request;\nappointment stays confirmed")]
  Late --> Rev{"Staff approves?"}
  Rev -- "Yes" --> Approved[("Mark cancelled\n+ record reviewer & reason")]
  Rev -- "No" --> Declined[("Keep confirmed\n+ record decline reason")]
  Direct & Approved & Declined --> Mail["Resend: notify patient"]:::external
  classDef external stroke-dasharray: 6 4
```

### 5.3 Dentist Schedules & Conflict Guard (`/admin/schedules`)

```mermaid
flowchart TD
  Start(["Authorized staff edits\nhours, holiday, or leave"]) --> Check["Check overlapping\nexisting appointments"]
  Check --> Conflict{"Any conflicts?"}
  Conflict -- "Yes" --> Block["Block change &\nlist affected appointments"]
  Block --> Resolve["Reschedule, reassign,\nor cancel each conflict"] --> Check
  Conflict -- "No" --> Save[("Save schedule / leave\n& recalculate live slots")]
  Save --> Done(["Public booking page\nreflects new schedule"])
```

### 5.4 Patient Records & Clinical SOAP Notes (`/admin/patients/{id}`)
`AllergyAlertBanner` is **always pinned above all tabs**. Receptionists cannot see or access the Clinical Visits tab.

```mermaid
flowchart TD
  Start(["Staff opens\npatient record"]) --> Banner["Pinned AllergyAlertBanner\n(always visible)"]
  Banner --> Perm{"Has clinical note\npermission?"}
  Perm -- "No (Receptionist)" --> Hide["Hide Clinical Visits tab\n& block API access"]
  Perm -- "Yes (Clinical / Owner / Mgr)" --> Tab["Show Clinical Visits tab\n(SOAP notes history)"]
  Tab --> State{"Note state?"}
  State -- "Draft" --> Edit["Create or edit\ndraft SOAP note"]
  Edit --> Fin["Authorized user\nfinalizes note"]
  Fin --> Lock[("Lock original note\n(immutable)")]
  State -- "Finalized" --> Amend[("Create auditable amendment\nlinked to original + author + time")]
  Lock & Amend --> Done(["History shows final note\n& all amendments"])
```

---

## 6. Subscription Billing & Platform Admin

### 6.1 Monthly Recurring Billing, Expiry & PDF Export (`/admin/billing`, `/admin/export`)
- **7-day free trial** on every new clinic.
- **Automatic monthly recurring billing** via Razorpay with signature-verified webhooks and deduplication.
- **Payment failure:** Owner is notified; Razorpay handles retries; normal access continues only through the already-paid period.
- **Cancellation:** Access continues through the end of the current paid period.
- **After expiry:** Clinic switches to **read-only mode** (operational writes blocked). Owner retains **Billing** and a **30-day Data Export period** providing a **PDF summary report only** (`/admin/export`).

```mermaid
flowchart TD
  Start(["7-Day Trial or Active\nMonthly Razorpay Plan"]) --> Event["Verified Razorpay webhook\n(signature + dedup + provider sync)"]:::external
  Event --> Paid{"Payment\nsuccessful?"}
  Paid -- "Yes" --> Active["Active: full clinic access\nthrough paid-through date"]
  Paid -- "No (failed)" --> PastDue["Notify owner; follow\nRazorpay retries"]
  PastDue --> Before{"Paid-through\ndate passed?"}
  Before -- "No" --> Active
  Before -- "Yes" --> RO["Expired: Read-Only Mode\n(writes blocked)"]
  RO --> Export["30-Day Export Window:\nBilling + PDF summary report\n(/admin/export)"]
  Export --> Retain(["Apply approved data\nretention & deletion policy"])
  classDef external stroke-dasharray: 6 4
```

### 6.2 Platform Admin Oversight (`/platform-admin`)

```mermaid
flowchart TD
  Start(["Platform Admin opens\n/platform-admin"]) --> Guard["Verify platform-admin access\n(ZERO patient / clinical data)"]
  Guard --> Dir["Clinic directory, verification\nstatus & platform metrics"]
  Dir --> Act{"Action?"}
  Act -- "Verification" --> V["Approve or reject\nclinic verification"]
  Act -- "Clinic status" --> S["Suspend or reactivate\nclinic"]
  V & S --> Step{"Step-up auth\nrequired?"}
  Step -- "Yes" --> Auth["Complete step-up\nauthentication"] --> Save
  Step -- "No" --> Save[("Validate permission,\nupdate clinic & audit log")]
  Save --> Done(["Refresh directory"])
```

---

## 7. Cross-Panel Data Impact & Logical Tables

| Change Made In | Saved Records | Affects |
|---|---|---|
| **Website & Treatments** | `clinics`, `treatments`, `clinic_cancellation_policies` | Public site, booking modes, cancellation wording |
| **Dentist Schedules** | `dentist_schedules`, `leave_requests` | Live booking slots (conflict-checked) |
| **Staff & Codes** | `staff_join_codes`, `clinic_memberships` | Invitations, job titles & permissions |
| **Patient Booking / Portal** | `appointments`, `appointment_reschedule_requests`, `appointment_reschedule_offers`, `cancellation_requests` | Queues, calendar, portal & notifications |
| **Patient Record** | `patients` | Demographics & pinned `AllergyAlertBanner` |
| **Clinical Visits** | `clinical_visits`, `clinical_visit_amendments` | Drafts, locked notes, amendments & audit log |
| **Billing** | `subscriptions`, `webhook_events` | Access state, owner alerts & PDF export window |
| **Platform Admin** | `clinics` | Verification status & active/suspended state |

### Key Status Transitions
- **New booking (approval):** `requested` → `confirmed` (after recheck) / `declined` / `expired` (auto after 48h).
- **Rescheduling:** `pending` → `under_review` → `confirmed`; or `alternative_offered` (24h expiry) → `accepted` → `confirmed`; `declined`/`expired` leaves original unchanged.
- **Late cancellation:** `pending` → `approved` (`cancelled`) or `declined` (stays `confirmed`).
- **Subscription:** `trial` / `active` → `past_due` (keeps access through `paid_through_at`) → `expired_read_only` (30-day PDF export window) → retention/deletion.

---

## 8. Centralized Role-Permission Matrix

Job titles remain distinct (`Owner`, `Manager`, `Receptionist`, `Dentist`, `Assistant`, `Nurse`, `Hygienist`), mapped to shared permission profiles enforced across **UI**, **server APIs**, and **database RLS**.

| Permission | Owner | Manager | Receptionist | Dentist | Nurse / Asst / Hygienist | Patient | Platform Admin |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| Subscription & PDF export | Yes | No | No | No | No | No | No |
| Clinic create / delete | Yes | No | No | No | No | No | Suspend only |
| Website, settings & cancellation policy | Yes | Yes | No | No | No | No | No |
| Staff & join codes | Yes | Yes | No | No | No | No | No |
| Schedule management | Yes | Yes | Yes | No | No | No | No |
| Review reschedule / cancel requests | Yes | Yes | Yes | No | No | No | No |
| Request leave | No | No | No | Yes | No | No | No |
| Patient records read | Yes | Yes | Yes | Yes | Yes | Own only | No |
| Patient records write | Yes | Yes | Yes | Yes | No | No | No |
| Appointments read | Yes | Yes | Yes | Yes | Yes | Own only | No |
| Appointments write | Yes | Yes | Yes | Yes | No | Cancel own (policy) | No |
| Create reschedule / late-cancel request | No | No | No | No | No | Yes | No |
| Clinical notes (read / draft) | Yes | Yes | No | Yes | Yes (draft) | No | No |
| Finalize & amend SOAP notes | Yes | Yes | No | Yes | No | No | No |
| Dashboard metrics | Yes | Yes | Yes | Yes | Yes | No | Aggregate only |

---

## 9. Core Safeguards & Acceptance Checklist (14 Approved Decisions)

| # | Decision | Expected Behaviour / Acceptance Check |
|---|---|---|
| 1 | **Diagram design** | Consistent black-and-white visual style; labels and arrows match written notes. |
| 2 | **Clinic URLs** | Subdomain (`brightsmile.coax.com`) and path fallback (`coax.com/site/brightsmile`) resolve to one clinic ID with full isolation. |
| 3 | **Patient accounts** | Signed-out or unverified users cannot book; verified patients access only their own clinic records. |
| 4 | **Approval workflow** | Pending requests do not reserve slots; receptionist rechecks availability before confirming; **auto-expire after 48h** with email notice. |
| 5 | **Schedule conflicts** | Conflicting working-hour, holiday, or leave edits are blocked until every affected appointment is resolved. |
| 6 | **Subscription billing** | Monthly recurring Razorpay plans; invalid webhooks rejected; replayed events deduplicated. |
| 7 | **Expired policy** | 7-day trial → read-only expiry (billing + **PDF summary report export** open for 30 days) → retention/deletion policy. |
| 8 | **Website builder** | Guided structured editor (info, treatments, team, branding, images, booking modes, cancellation policy, preview & publish). |
| 9 | **Roles & permissions** | Distinct titles + shared permission profiles enforced in UI, server APIs, and database RLS. |
| 10 | **SOAP finalization** | Drafts editable; finalized notes locked; corrections recorded as auditable amendments. |
| 11 | **Patient rescheduling** | Verified patient submits preferred window; original appointment stays confirmed until replacement is confirmed. |
| 12 | **Alternative offers** | Reception offers alternative times with 24h default expiry; slots not held; acceptance rechecks availability in a transaction. |
| 13 | **Failed payments** | Owner notified; follows Razorpay retries; normal access kept only through paid-through date. |
| 14 | **Cancellation rules** | 24h default minimum notice; saved per appointment; late cancellations enter staff review queue and are audited. |
