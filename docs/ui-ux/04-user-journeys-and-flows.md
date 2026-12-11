# 04 — User Journeys and Flows

## 1. Core End-to-End Flows

```mermaid
flowchart LR
    LAND["app.coax.com Landing"] --> OWN["/onboarding/owner"]
    LAND --> STF["/onboarding/staff"]
    OWN --> PLAN["7-Day Trial ($0) or Razorpay USD Plan"]
    PLAN --> REG["Create Clinic (1..5) + Slug + TZ"]
    REG --> ADM["<slug>.coax.com/admin"]
    STF --> CODE["Enter Single-Use Code"]
    CODE --> VER["Read-Only Clinic & Bound Role"]
    VER --> ADM
    PUB["<slug>.coax.com"] --> BOOK["/book Select Treatment"]
    BOOK -- "Instant Eligible" --> SLOT["Pick Date & Slot -> Confirmed"]
    BOOK -- "Approval-Based" --> REQ["Preferred Window -> Requested"]
    PUB --> PAT["/patient View / Cancel / Reschedule"]
```

## 2. Key Flow Behaviors
- **Instant vs. Approval Booking (`/book`):** Selecting an instant-eligible treatment loads real-time clinic-timezone slots (`SlotPicker`); concurrent `23P01` conflicts trigger a non-destructive toast + slot refresh. Approval-based treatments collect preferred windows and create a `Requested` appointment for Receptionist triage.
- **Chairside Clinical Visit (`/admin/patients/[id]`):** Receptionists see Overview + Appointments; Dentists see the pinned `AllergyAlertBanner` and `Clinical Visits` tab to record treatments performed and mark the appointment `Completed`.
- **Subscription Lock (`LockedClinicGate`):** Suspended or expired clinics show a clear billing CTA to Owners in `/admin` and a clean *"This clinic is currently unavailable"* state on `<slug>.coax.com`.
