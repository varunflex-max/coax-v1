# 20 — Graphics and Visual Assets

## 1. Visual Asset Direction
- **Style:** Clean, geometric, minimalist medical vector graphics with `2px` stroke weight (`#0F766E` primary, `#0369A1` secondary, `#CBD5E1` neutral) and soft `#F0FDFA` / `#F0F9FF` tint fills.
- **Where Visuals Are Used:**
  - **Public Hero:** Clean dental care / live availability card graphic (no generic stock clutter).
  - **Empty States:** Lightweight inline SVG illustrations (`64x64px`) for *"No appointments today"*, *"No pending requests"*, and *"No patients yet"*.
  - **Avatars & Clinic Media:** `1:1` rounded-full dentist avatars with high-contrast initials fallback; clinic logo (`PNG`/`WebP`/`SVG` max `2MB`).

## 2. Optimization & Accessibility Rules
- Inline SVGs for all UI icons and empty-state graphics (zero extra network requests).
- `next/image` with explicit `width`/`height` or `aspect-ratio` containers on all raster clinic photos/avatars (`WebP`/`AVIF` preferred) to guarantee `CLS <= 0.1`.
- Every meaningful image includes descriptive `alt` text; decorative graphics use `aria-hidden="true"`.
