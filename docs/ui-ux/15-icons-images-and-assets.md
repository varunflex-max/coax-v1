# 15 — Icons, Images, and Assets

## 1. Iconography Standard
- **Style:** Single consistent `2px` stroke-weight outline icon style (Lucide-compatible inline SVGs) with `round` linecap/linejoin — zero mixed icon packs.
- **Sizes:** `16px` (inline buttons/badges), `20px` (sidebar nav/inputs), `24px` (section headers/empty states).
- **Alignment:** Vertically centered (`items-center`) with `8px` (`gap-2`) spacing next to labels.

## 2. Clinic Media & Uploads
- **Allowed Formats:** `PNG`, `JPG`, `WebP` (max `2MB`) for clinic logo, hero image, and dentist avatars via `FileUpload`.
- **Aspect Ratios & Fallbacks:** Dentist avatars `1:1` (`48px` or `64px` rounded-full) with initials fallback (`SP`) when no photo is uploaded; hero image `16:9` or `4:3` with `object-cover`.
- **Alt Text:** Meaningful `alt` attributes on all dentist photos and clinic logos; `aria-hidden="true"` on decorative SVGs.
