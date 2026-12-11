# 07 — Color System

## 1. COAX Healthcare Palette (Admin & Platform)
| Role | Token | HEX | Usage |
|---|---|---|---|
| **Primary Brand** | `--coax-primary` | `#0F766E` | Primary buttons, active nav text, links, focus accents |
| **Primary Hover** | `--coax-primary-hover` | `#115E59` | Primary button hover/pressed states |
| **Primary Tint** | `--coax-primary-tint` | `#F0FDFA` | Active sidebar item bg, hero tint, selected plan card |
| **Secondary Brand** | `--color-secondary` | `#0369A1` | Secondary CTAs, Platform Admin accents, staff badges |
| **Main Background** | `--coax-bg` | `#F8FAFC` | App canvas (`slate-50`) |
| **Surface / Card** | `--coax-surface` | `#FFFFFF` | Cards, tables, modals, sidebar, top bar |
| **Border Default** | `--coax-border` | `#E2E8F0` | Card borders, table dividers |
| **Border Input** | `--color-border-input` | `#CBD5E1` | Form inputs, selects, outline buttons |
| **Text Primary** | `--color-text-primary` | `#0F172A` | Headings, table primary cells, labels |
| **Text Secondary** | `--color-text-secondary` | `#475569` | Body copy, descriptions, inactive nav |
| **Text Muted** | `--color-text-muted` | `#64748B` | Captions, timestamps, table headers |
| **Disabled** | `--color-disabled-bg` | `#F1F5F9` | Disabled inputs/buttons (`opacity-50` on controls) |

## 2. Semantic Status Colors (Paired with Text Labels)
| State | Foreground HEX | Background HEX | Border HEX | Applied To |
|---|---|---|---|---|
| **Success** | `#047857` | `#ECFDF5` | `#A7F3D0` | `Confirmed`, `Completed`, `Active`, verified invite |
| **Warning** | `#B45309` | `#FFFBEB` | `#FDE68A` | `Requested`, `Pending`, `Trialing`, `Approval Request` |
| **Error / Danger** | `#BE123C` | `#FFF1F2` | `#FECDD3` | `Cancelled`, `No-Show`, `AllergyAlertBanner`, `Suspended`, Zod errors |
| **Info** | `#0369A1` | `#F0F9FF` | `#BAE6FD` | `Checked In`, `Instant Booking`, Platform Admin isolation notice |

## 3. Public Clinic Themeable Tokens
- `--clinic-primary`: Defaults to `#0F766E`. When customized in `/admin/website`, foreground text automatically resolves to `#FFFFFF` or `#0F172A` to maintain `>= 4.5:1` WCAG AA contrast.
