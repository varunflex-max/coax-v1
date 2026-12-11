# 06 — Visual Design Direction

## 1. Selected Direction: Calm Clinical Precision (Clean & Functional Healthcare SaaS)
- **Why It Fits COAX:** Dental patients need immediate warmth, clarity, and trust when booking care; clinic staff need high-contrast, low-fatigue scannability under busy front-desk and chairside conditions.
- **Core Visual Traits:**
  - **Crisp Surfaces:** Pure white cards (`#FFFFFF`) resting on cool slate canvas (`#F8FAFC`) with hairline `1px` borders (`#E2E8F0`) and subtle elevation (`0 1px 2px rgba(15, 23, 42, 0.05)`).
  - **Medical Teal + Sky Authority:** Deep Teal (`#0F766E`) signals clinical hygiene and primary action; Sky Blue (`#0369A1`) supports informational and staff-specific pathways.
  - **Zero Visual Noise:** Generous whitespace, predictable left-aligned grids, and restrained micro-interactions instead of heavy gradients or decorative glassmorphism.

## 2. Public vs. Admin Separation
- **Admin & Platform Portals:** Strictly locked to the fixed COAX Healthcare Palette for predictable muscle memory across clinics.
- **Public Clinic Websites (`<slug>.coax.com`):** Support per-clinic `--clinic-primary` (with automatic WCAG contrast check for button foreground `#FFFFFF` vs. `#0F172A`) and curated `--clinic-font` while preserving the clean layout grid.
