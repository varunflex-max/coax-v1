# 05 — Information Architecture

## 1. Seven Separated Environments
1. **COAX Platform Landing (`app.coax.com` / `/`):** Dual-CTA entry (**Owner / Manager Portal** vs. **Join Clinic as Staff**).
2. **Owner / Manager Onboarding (`/onboarding/owner`):** Auth → Plan Selection → Clinic Creation (1–5 clinics).
3. **Staff Onboarding (`/onboarding/staff`):** Auth → Registration Code Entry → Read-Only Clinic & Role Verification.
4. **Public Clinic Website (`/site/[slug]`):** Home (Hero), About, Treatments (+ Details), Dentists (+ Profiles), Contact & Opening Hours.
5. **Patient Booking & Portal (`/site/[slug]/book`, `/site/[slug]/patient`):** Guest booking wizard + optional signed-in appointment management.
6. **Clinic Admin Portal (`/site/[slug]/admin/*`):** Role-filtered workspace scoped to one active `clinic_id`.
7. **Platform Admin Portal (`/platform-admin`):** Multi-tenant clinic/subscription oversight only.

## 2. Admin Navigation Structure (`/site/[slug]/admin/*`)
- **Top Bar:** Left = COAX mark + **Clinic Switcher** (*"Active Clinic"*). Right = **Role Badge(s)** + **User Account Menu** (plus `OfflineStatusBanner` when offline/syncing).
- **Left Sidebar (`240px` desktop, slide-over drawer on mobile):**
  - `Dashboard` (`/admin`) — All clinic roles
  - `Appointments` (`/admin/appointments`) — All clinic roles
  - `Patients` (`/admin/patients`) — All clinic roles
  - `Dentist Schedule` (`/admin/schedules`) — Owner, Manager, Receptionist, Dentist
  - `Staff & Codes` (`/admin/staff`) — Owner, Manager only
  - `Website & Treatments` (`/admin/website`) — Owner, Manager only
  - `Subscription & Billing` (`/admin/billing`) — Owner only
