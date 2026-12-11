# 11 — Page and Screen Specifications

## 1. Required Page Templates & Screen Inventory
| Route | Template Type | Intended User | Primary Actions | Empty / Error / Loading States |
|---|---|---|---|---|
| `/` | Platform Landing | Owners, Managers, Staff | Enter Owner Portal / Join as Staff | Static instant render |
| `/onboarding/owner` | 3-Step Wizard | Clinic Owner / Manager | Select Trial/Razorpay plan, Create Clinic | Inline Zod validation, Razorpay retry |
| `/onboarding/staff` | Code Verification | Staff Candidate | Enter code, Confirm read-only role & join | Invalid/expired/used code inline alert |
| `/platform-admin` | Tenant Oversight Table | Platform Admin | Search clinics, Suspend / Reactivate | Empty search state, ConfirmDialog on suspend |
| `/site/[slug]` | Public Clinic Website | Guest Patient | Book Appointment, Explore Treatments/Dentists | `LockedClinicGate` unavailable page if suspended |
| `/site/[slug]/book` | Booking Wizard | Guest Patient | Select treatment, Pick slot/window, Confirm | Skeleton slots, "No slots", `23P01` conflict refresh |
| `/site/[slug]/patient` | Patient Portal | Signed-In Patient | View, Reschedule, Cancel upcoming visits | Empty upcoming list + "Book New Visit" CTA |
| `/site/[slug]/admin` | Admin Dashboard | All Clinic Staff | View KPIs, Today's Schedule, Activity Feed | Skeleton cards, zero-appointment CTA |
| `/site/[slug]/admin/appointments` | Data Listing + Triage | Receptionist, Dentist, Owner | Filter, Confirm/Assign, Check-In, Cancel | Empty filter state, conflict toast |
| `/site/[slug]/admin/patients/[id]` | Detail + Clinical Form | Staff (`Clinical Visits` hidden for Receptionist) | View `AllergyAlertBanner`, Record Clinical Visit | Missing notes validation, 403 guard |
| `/site/[slug]/admin/staff` & `/schedules` | Management + Schedule | Owner, Manager, Dentist | Generate role-bound code, Revoke, Leave request | Empty pending codes state |
| `/site/[slug]/admin/website` | Configurator + Catalogue | Owner, Manager | Edit `--clinic-primary`, font, treatments, preview | Contrast warning, upload size/type error |
| `/site/[slug]/admin/billing` | Subscription Settings | Owner only | Upgrade/manage Razorpay plan | Locked gate banner if expired |
