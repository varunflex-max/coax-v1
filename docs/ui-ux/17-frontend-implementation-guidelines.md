# 17 — Frontend Implementation Guidelines

## 1. Architecture & Styling Rules
- **Stack:** Next.js 15 App Router + React 19 + TypeScript + Tailwind CSS v4 (`src/app/globals.css`).
- **Centralized Tokens:** Map `docs/ui-ux/design-tokens.json` into CSS custom properties in `src/app/globals.css` (`--coax-primary`, `--coax-bg`, `--clinic-primary`, motion durations/easings).
- **Reuse Existing Components:** Extend `src/components/ui/Button.tsx`, `FormControls.tsx`, `Primitives.tsx`, `ConfirmDialog.tsx`, `layouts/AdminShell.tsx`, and `shared/AllergyAlertBanner.tsx` rather than duplicating UI primitives.
- **No Fake Backend:** Connect only to existing Server Actions, API routes (`/api/*`), and Supabase queries; preserve all RBAC and tenant isolation checks.

## 2. Design-to-Code Consistency
- Every implemented screen must match the approved Figma layout, spacing (`4px` grid), typography (`Inter`), and semantic status badges.
- After implementation, verify rendered screens in a headless/live browser at Mobile (`390px`), Tablet (`768px`), and Desktop (`1280px`/`1440px`) viewports.
