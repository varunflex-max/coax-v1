# COAX V1 — Frontend Design Improvement Plan

Audit of the existing Next.js 15 / Tailwind v4 frontend (no functional changes).

## 1. Audit summary

What already works well

- Next.js 15 App Router with React 19, Tailwind CSS v4, Zod validation.
- Real business logic preserved: Supabase auth, clinic RBAC (`hasClinicPermission`), API routes, Razorpay checkout, Resend email, pagination, ConfirmDialog focus management.
- Reusable UI layer already exists: `Button`, `Primitives` (Card, StatusBadge, Alert, EmptyState), `FormControls` (Input, Select, Textarea), `ConfirmDialog`, `AdminShell`.
- Data tables keep a desktop table plus a mobile card list; forms use labelled fields with hints/errors; dialogs trap focus and restore it on close.
- Clinical safety rules are encoded (AllergyAlertBanner, role-gated nav, zero clinical access on platform admin).

What is visually inconsistent / broken (design layer)

- `globals.css` defines `--coax-*` variables, but the shared components ignore them and use hardcoded Tailwind palette classes (`teal-*, sky-*, rose-*, slate-*`), so the approved token contract in `docs/ui-ux/07` is not applied.
- `Button` mixes three accent colors (teal primary, sky secondary, rose danger) and hardcodes focus rings in teal-600.
- Several pages bypass the design system with ad-hoc styled elements: billing "Export clinic data" is a hand-rolled anchor styled like a button; patient/booking/landing/not-found/error pages hand-roll teal buttons; onboarding pages use `bg-teal-50` callout boxes; `SubscriptionOptions` uses teal-200/300 ad-hoc borders.
- `AdminShell` uses ad-hoc slate/teal classes instead of token utilities.
- Table headers/cards across pages repeat ad-hoc `bg-slate-50`, `border-slate-200`, `divide-slate-100` patterns instead of a single surface/border token language.

## 2. Design decisions (final visual direction)

- Keep the approved identity: Inter typeface, `--coax-primary: #0F766E` brand, minimal surfaces, 8px card radius, 1px borders, subtle elevation. No new colors, no gradients, no glassmorphism.
- Register the approved token set as Tailwind theme tokens so utilities like `bg-coax-surface`, `text-coax-text`, `border-coax-border`, `ring-coax-primary`, `bg-coax-success-bg` exist.
- Centralize component styling in the shared UI layer; pages consume `Button`, `Card`, `StatusBadge`, `Alert`, `Input/Select/Textarea`, `ConfirmDialog`.

## 3. Implementation plan

Phase 2 (design tokens): extend `src/app/globals.css` with the approved tokens (`--coax-primary`, `--coax-primary-hover`, `--coax-primary-tint`, `--coax-secondary`, `--coax-bg`, `--coax-surface`, `--coax-border`, `--coax-border-input`, text tokens, disabled token, and the four semantic token triples) exposed through `@theme inline` as `coax-*` utilities.

Phase 3 (shared layout): restyle `AdminShell` header/sidebar/mobile drawer to token utilities; keep behavior unchanged.

Phase 4 (reusable components): rewrite `Button`, `Primitives` (Card, StatusBadge, Alert, EmptyState), `FormControls` (Input, Select, Textarea), `ConfirmDialog` to consume token utilities. Preserve every prop signature and behavior (loading, disabled, focus management, ARIA).

Phase 5 (page-level cleanup, minimal): replace ad-hoc styled elements with design-system components — billing export link → `Button` outline; hand-rolled teal buttons on landing/not-found/error/patient/booking → `Button`; onboarding teal callout boxes → `Alert` info/success; `SubscriptionOptions` teal ad-hoc borders → token utilities.

Phase 6 (responsive/a11y): no layout changes; existing responsive patterns (table + mobile list) are preserved. Focus rings become 2px `--coax-primary`; motion respects `prefers-reduced-motion` (already handled in globals.css).

## 4. Files to modify

- `src/app/globals.css` — token registration.
- `src/components/ui/Button.tsx`
- `src/components/ui/Primitives.tsx`
- `src/components/ui/FormControls.tsx`
- `src/components/ui/ConfirmDialog.tsx`
- `src/components/layouts/AdminShell.tsx`
- `src/components/billing/SubscriptionOptions.tsx`
- `src/app/site/[slug]/admin/billing/page.tsx`
- `src/app/site/[slug]/patient/page.tsx`
- `src/app/site/[slug]/book/page.tsx`
- `src/app/page.tsx`, `src/app/not-found.tsx`, `src/app/error.tsx`
- `src/app/(platform)/onboarding/owner/page.tsx`, `src/app/(platform)/onboarding/staff/page.tsx`
- `src/app/(platform)/platform-admin/PlatformAdminClient.tsx` (header alignment only)

Backend, database, auth, API contracts, navigation structure, and data flows are untouched.
