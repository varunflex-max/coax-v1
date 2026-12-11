# 16 — Figma Design Guidelines

## 1. Figma File & Organization
- **Active Figma File:** `COAX V1 — UI/UX & Interactive Panels` (`https://www.figma.com/design/zGtU4cWTv7cX9ezlQlNp8S`)
- **Page Structure (Starter Plan 3-Page Architecture):**
  1. `01 · Design System & Motion` — `COAX Tokens` variables, text/effect styles, reusable component sets (`Button`, `StatusBadge`, `AllergyAlertBanner`, `StatCard`), and the `2.5s` Interactive Motion Choreography Stage.
  2. `02 · Public Site, Booking & Onboarding` — Public Clinic Website (Desktop `1440px` + Mobile `390px`), Booking Wizard (`/book`), Patient Portal (`/patient`), COAX Landing (`/`), Owner Onboarding (`/onboarding/owner`), Staff Registration (`/onboarding/staff`).
  3. `03 · Admin & Platform Panels` — Clinic Admin Dashboard (`/admin`), Appointments (`/admin/appointments`), Patient Profile & Clinical Visits (`/admin/patients/[id]`), Staff/Codes (`/admin/staff`), Website Customizer (`/admin/website`), Platform Admin (`/platform-admin`).

## 2. Figma Standards
- Use **Auto Layout** on all containers, **Figma Variables** (`COAX Tokens`) for colors/spacing/radii, and **Component Sets** with explicit variant properties.
- Keep all UI text, vectors, and components editable (never flatten screens into static images).
- Represent motion via Figma `manualKeyframeTracks` on descendant nodes and prototype `reactions` for key navigation flows.
