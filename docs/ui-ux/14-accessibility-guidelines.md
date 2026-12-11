# 14 — Accessibility Guidelines (WCAG 2.2 AA)

## 1. Mandatory Standards
- **Color Contrast:** `>= 4.5:1` for normal text, `>= 3:1` for large text (`>= 18px` bold or `>= 24px`) and UI borders/icons. Public `--clinic-primary` buttons automatically compute `#FFFFFF` vs. `#0F172A` text contrast.
- **No Color-Only Meaning:** `StatusBadge` always pairs semantic color with a dot + text label; `AllergyAlertBanner` pairs `#FFF1F2`/`#BE123C` with explicit `! ALLERGY ALERT` text.
- **Keyboard & Focus:** All interactive elements reachable via `Tab`; `2px` visible focus ring (`focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2`); `Escape` closes modals/drawers/dropdowns.
- **Semantic Structure & Forms:** Logical `h1 -> h2 -> h3` hierarchy; explicit `<label htmlFor>` on every input; `aria-label` on icon-only buttons; `aria-live="polite"` on slot updates and toasts.
- **Reduced Motion:** Honor `@media (prefers-reduced-motion: reduce)` by disabling transforms/staggers and falling back to instant or `100ms` opacity fades.
