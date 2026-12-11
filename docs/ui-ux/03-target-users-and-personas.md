# 03 — Target Users and Personas

COAX V1 serves **9 distinct user roles** across 7 separated environments:

| Role | Primary Environment | Key Responsibilities | Core UX Needs |
|---|---|---|---|
| **Clinic Owner** | `/onboarding/owner`, `/admin/*` | Trial/Razorpay billing, 1–5 clinics, staff codes, website config, full operations | Clear clinic switcher, billing status visibility, zero-friction onboarding |
| **Clinic Manager** | `/onboarding/staff`, `/admin/*` | Daily operations, staff codes, website & treatments (no billing/clinic deletion) | Fast triage of appointments & staff without billing clutter |
| **Dentist** | `/admin`, `/admin/patients/[id]`, `/admin/schedules` | Own schedule, chairside `AllergyAlertBanner`, record `clinical_visits`, leave requests | Immediate allergy visibility, clean clinical note form, own-schedule default |
| **Receptionist** | `/admin/appointments`, `/admin/patients` | Confirm `Requested` bookings, assign dentists, check-in, reschedule/cancel | Fast conflict-free slot assignment; `Clinical Visits` tab hidden |
| **Assistant / Nurse / Hygienist** | `/admin`, `/admin/patients/[id]` | Chairside schedule, patient allergies/conditions, policy-permitted visit assistance | High-contrast allergy banner, 44px+ tablet/chairside touch targets |
| **Guest Patient** | `<slug>.coax.com`, `/book` | Browse clinic info, book instant slot or submit approval request | Trustworthy clinic branding, transparent pricing/duration, fast mobile booking |
| **Portal Patient** | `<slug>.coax.com/patient` | View upcoming appointments, cancel or reschedule | Simple status badges and clear reschedule/cancel confirmation |
| **Staff Candidate** | `/onboarding/staff` | Redeem single-use role-bound registration code | Read-only clinic/role preview before joining, clear expired/invalid errors |
| **Platform Admin** | `app.coax.com/platform-admin` | Search clinics, inspect trial/subscription status, suspend/reactivate | Fast status filtering; strict zero-access boundary to clinical data |
