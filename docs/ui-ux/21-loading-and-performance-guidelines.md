# 21 — Loading and Performance Guidelines

## 1. Core Web Vitals Targets
- **LCP (Largest Contentful Paint):** `<= 2.5s`
- **INP (Interaction to Next Paint):** `<= 200ms`
- **CLS (Cumulative Layout Shift):** `<= 0.1`
- Tracked in production via `WebVitalsReporter` (`src/components/shell/WebVitalsReporter.tsx`) and `@vercel/analytics`.

## 2. Loading Patterns (No Blank Screens, No Fake Progress)
- **Route & Page Shells:** Use Next.js `loading.tsx` and layout-matched **skeleton screens** (`animate-pulse` on `#E2E8F0` blocks) for KPI cards, `DataTable` rows, and `SlotPicker` grids so dimensions match the loaded UI (`CLS = 0`).
- **Inline Actions:** Buttons show an inline `16px` spinner + `disabled` state during Server Action / API mutations (e.g., `Confirm Instant Booking`, `Save Clinical Visit`).
- **Fast Client Navigation:** Use Next.js `<Link>` with automatic prefetching inside `AdminShell` and public navbar; keep sidebar and top bar mounted across `/admin/*` route transitions.
- **No Unnecessary Reloads:** Update table filters, tabs, and slot availability via React state / targeted fetch rather than `window.location.reload()`.
- **Font & Bundle Optimization:** Load `Inter` via `next/font/google` (`display: "swap"`), keep client components lean (`"use client"` only on interactive leaves), and lazy-load heavy modals (`ConfirmDialog`, `ConflictResolutionModal`) when opened.
