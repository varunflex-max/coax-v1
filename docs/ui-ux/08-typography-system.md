# 08 — Typography System

## 1. Font Families & Licensing
- **Primary Font (Platform & Admin):** `Inter` (SIL Open Font License, loaded via `next/font/google` in `RootLayout` with `display: "swap"`).
- **Fallback Stack:** `ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`
- **Public Clinic Website Curated Choices (`--clinic-font`):**
  - `Inter` (Default, clean geometric sans)
  - `Plus Jakarta Sans` (Warm modern sans)
  - `DM Sans` (Friendly rounded sans)
  - `Lora` (Editorial serif for boutique practices, paired with `Inter` for UI controls/forms)

## 2. Type Scale
| Token | Role | Size / Line Height | Weight | Letter Spacing |
|---|---|---|---|---|
| `text-hero` | Public Hero H1 | `40px / 48px` (Mobile `26px / 32px`) | `700` Bold | `-0.025em` |
| `text-h1` | Page Title H1 | `24px / 32px` | `700` Bold | `-0.02em` |
| `text-h2` | Section Heading H2 | `18px / 28px` | `600` SemiBold | `-0.01em` |
| `text-h3` | Card / Subheading H3 | `14px / 20px` | `600` SemiBold | `0` |
| `text-body` | Body / Table Cell | `14px / 20px` | `400` Regular | `0` |
| `text-label` | Form Label / Button | `13px / 18px` | `500`–`600` Medium/SemiBold | `0` |
| `text-caption` | Caption / Badge / Meta | `12px / 16px` | `400`–`500` | `0` |
