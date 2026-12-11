# 19 — Animation and Motion System

## 1. Motion Philosophy
COAX motion is **calm, purposeful, and clinically responsive**: transitions clarify state changes (slot selection, drawer opening, booking confirmation) without slowing down busy receptionists or distracting chairside clinicians.

## 2. Duration & Easing Tokens
| Token | Duration | Easing | Usage |
|---|---|---|---|
| `--motion-fast` | `150ms` | `cubic-bezier(0.2, 0, 0, 1)` (`ease-out`) | Button hover/press, input focus, checkbox/toggle, slot chip hover |
| `--motion-base` | `220ms` | `cubic-bezier(0.16, 1, 0.3, 1)` (`ease-out-expo`) | Dropdowns, tabs indicator, toast entrance, card hover elevation |
| `--motion-panel` | `280ms` | `cubic-bezier(0.16, 1, 0.3, 1)` | Modal open/close, mobile sidebar slide-over drawer |
| `--motion-stagger` | `40ms` step (max `160ms`) | `cubic-bezier(0.16, 1, 0.3, 1)` | Public hero + KPI card entrance (initial mount only) |

## 3. Micro-Interactions & GPU Performance
- **Animate ONLY `transform` and `opacity`** (plus `border-color`/`background-color` for subtle state feedback). Never animate `width`, `height`, `top`, `left`, or `margin` to prevent layout thrashing and CLS.
- **Buttons:** `transition-transform duration-150 active:scale-[0.98]`.
- **Cards (Interactive):** Subtle `hover:border-teal-600/40 hover:-translate-y-0.5 transition-all duration-200` on selectable treatment/plan cards.
- **Modals & Drawers:** Backdrop `opacity: 0 -> 1` (`200ms`) + panel `translateY(8px) scale(0.98) -> translateY(0) scale(1)` (`240ms`).
- **Reduced Motion (`@media (prefers-reduced-motion: reduce)`):** Disable all `translate`/`scale` transforms and staggers; keep instant state changes or `100ms` opacity fades.
