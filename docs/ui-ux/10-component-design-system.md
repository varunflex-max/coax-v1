# 10 — Component Design System

All components map directly to `src/components/ui/`, `src/components/shared/`, and `src/components/layouts/`.

| Component | Variants & Sizes | Required States | Notes |
|---|---|---|---|
| **`Button`** | `primary`, `secondary`, `outline`, `ghost`, `danger` · `sm` (32px), `md` (40px), `lg` (44px) | Default, Hover, Focus-visible (`ring-2`), Active (`scale-[0.98]`), Disabled (`opacity-50`), Loading (inline spinner) | `44px` min height on mobile CTAs |
| **`Input` / `Select` / `Textarea`** | `md` (`40px` desktop, `44px` mobile) | Default, Focus, Error (`border-rose-600` + `aria-describedby`), Disabled, Read-only | Explicit `<label>` required |
| **`StatusBadge`** | `requested`, `confirmed`, `checked_in`, `completed`, `cancelled`, `no_show`, `active`, `trialing`, `suspended`, `locked` | Static pill with `6px` dot + text label | Never color-only |
| **`AllergyAlertBanner`** | Compact & Expanded | Pinned above patient tabs when `allergies` is non-empty | High-contrast `#FFF1F2` bg, `#BE123C` badge |
| **`StatCard`** | Default KPI card | Loading skeleton, Loaded, Error fallback | Used in `/admin` 4-up KPI row |
| **`SlotPicker`** | Date strip + 15/30/45/60-min slot buttons | Loading skeleton, Available, Selected (`#0F766E`), Empty, `23P01` conflict refresh | Always displays clinic IANA timezone |
| **`DataTable`** | Sortable headers, `20` rows/page | Loading skeleton rows, Empty state + CTA, Error retry; stacked cards on `<768px` | — |
| **`ConfirmDialog` / `Modal`** | `sm` (400px), `md` (560px), `lg` (720px) | Open/Close transition, Focus-trapped, `Escape` close | Explicit danger confirmation for Cancel/Suspend/Revoke |
| **`Toast` / `Alert`** | `success`, `info`, `warning`, `error` | Auto-dismiss 5s (`Toast`), Persistent (`Alert`) | `role="status"` / `role="alert"` |
| **`OfflineStatusBanner`** | Online/Syncing/Offline | Existing `src/components/offline/` integration | Non-blocking top banner |
