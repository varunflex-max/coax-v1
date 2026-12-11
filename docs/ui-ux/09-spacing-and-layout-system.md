# 09 — Spacing and Layout System

## 1. Spacing Scale (`4px` Base Unit)
`4px` (`1`), `8px` (`2`), `12px` (`3`), `16px` (`4`), `20px` (`5`), `24px` (`6`), `32px` (`8`), `48px` (`12`), `64px` (`16`).

## 2. Containers & Shell Dimensions
- **Public Website Container:** Max width `1152px` (`max-w-6xl`), horizontal page padding `20px` (mobile) / `32px` (tablet) / `64px` (desktop).
- **Clinic Admin & Platform Admin Container:** Max width `1280px`, `240px` fixed left sidebar on desktop (`>= 1024px`), `64px` top header bar height.
- **Grid System:** 12-column responsive CSS Grid (`gap-6` / `24px` on desktop, `gap-4` / `16px` on mobile).
- **Card Padding:** `16px`–`24px` (`p-4` to `p-6`); section vertical spacing `48px`–`64px` on public pages, `20px`–`24px` in admin panels.
- **Modal Widths:** `sm: 400px` (confirm dialogs), `md: 560px` (quick forms), `lg: 720px` (clinical/detail modals).

## 3. Radii, Borders & Elevation
- **Radii:** Inputs/Buttons `6px` (`rounded-md`), Cards/Alerts `8px` (`rounded-lg`), Modals/Shells `12px` (`rounded-xl`), Status Pills `9999px` (`rounded-full`).
- **Borders:** `1px solid #E2E8F0` (containers), `1px solid #CBD5E1` (inputs/outline buttons), `2px` focus ring (`#0F766E`).
- **Elevation:**
  - Level 0: Canvas (`#F8FAFC`, no shadow)
  - Level 1 (`Card Shadow`): `0 1px 2px rgba(15, 23, 42, 0.05)`
  - Level 2 (`Popover / Dropdown`): `0 4px 12px rgba(15, 23, 42, 0.08)`
  - Level 3 (`Modal Shadow`): `0 12px 28px -4px rgba(15, 23, 42, 0.12)`
