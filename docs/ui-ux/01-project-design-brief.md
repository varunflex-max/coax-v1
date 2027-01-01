# 01 — Project Design Brief

## 1. Project Identity
- **Project Name:** COAX V1
- **Category:** Cloud-based Multi-Tenant Dental Clinic Management SaaS
- **Core Purpose:** Enable dental clinic owners and staff to launch branded public clinic websites (`<slug>.coax.com`), accept instant or approval-based patient appointments, manage chairside clinical records safely, and oversee multi-clinic subscriptions (up to 5 clinics per owner).

## 2. Existing Technical Stack (Preserved)
- **Framework:** Next.js `15.3.2` (App Router) with React `19.1.0` and TypeScript `5.8.3`
- **Styling:** Tailwind CSS `4.1.7` (`@import "tailwindcss";` in `src/app/globals.css`)
- **Validation & Backend:** Zod `3.25.30`, Supabase (`@supabase/ssr`, `@supabase/supabase-js`), Resend (transactional email), Razorpay (USD billing)
- **Monitoring & Testing:** `WebVitalsReporter`, Vitest, Playwright
- **Hosting:** Cloudflare Workers via `@opennextjs/cloudflare`, with an hourly Cron Trigger for reminders
- **Out of Scope in V1:** Offline-first/PWA features (no offline providers or sync)

## 3. Approved Product Scope & Constraints
- **Public Clinic Website (`/site/[slug]`):** Home (Hero), About, Treatments & Services (+ details), Dentists (+ profiles), Contact & Opening Hours, Booking (`/book`), and Optional Patient Portal (`/patient`). *Excluded per V1 PRD:* Testimonials, Gallery, FAQs.
- **Staff Onboarding (`/onboarding/staff`):** Role is bound by the single-use registration code; staff never self-select roles.
- **Platform Admin (`/platform-admin`):** Clinic/subscription oversight and suspend/reactivate only; **zero access** to patient or clinical tables.
- **No Unnecessary Dependencies:** Use native CSS transitions, Tailwind v4 utilities, and inline 2px-stroke SVG icons rather than adding heavy animation or icon packages unless approved.

## 4. Reasonable Assumptions (Documented)
- **Light Mode Primary:** Both the COAX Admin Portal and Public Clinic Websites default to Light Mode for clinical legibility and chairside clarity; dark mode is not required in V1.
- **Themeable Public Accent Only:** Clinics customize `--clinic-primary` and `--clinic-font` on their public site, while `/admin` and `/platform-admin` remain locked to the COAX Healthcare Palette.
