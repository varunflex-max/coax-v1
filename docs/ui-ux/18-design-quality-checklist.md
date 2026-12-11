# 18 — Design Quality Checklist

Use this checklist before signing off on any COAX V1 Figma screen or frontend PR:

- [ ] **Visual & Token Consistency:** Uses `#0F766E` / `#0369A1` / `#F8FAFC` / `#FFFFFF` tokens (or `--clinic-primary` with WCAG contrast check on public sites); zero ad-hoc hex values.
- [ ] **Typography & Spacing:** `Inter` scale (`H1 24/32`, `H2 18/28`, `Body 14/20`, `Label 13/18`, `Caption 12/16`) on a `4px` spacing grid.
- [ ] **Clinical Safety & RBAC:** `AllergyAlertBanner` pinned above patient tabs; `Clinical Visits` hidden from Receptionist; `Platform Admin` has zero clinical data.
- [ ] **All Interactive States:** Default, Hover, Focus-visible (`2px` ring), Active, Disabled, Loading Skeleton, Empty State + CTA, and Error/Conflict (`23P01`) states present.
- [ ] **Responsive Behavior & Minimal Mobile Controls:** Verified at `390px` (stacked cards, `44px` targets, single sticky/predictable primary CTA with zero button hunting), `768px` (tablet), and `1280px`/`1440px` (desktop).
- [ ] **Motion & Performance:** GPU-only (`transform`, `opacity`), `prefers-reduced-motion` respected, LCP `<= 2.5s`, INP `<= 200ms`, CLS `<= 0.1`.
