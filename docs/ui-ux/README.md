# COAX V1 — UI/UX Design System & Frontend Documentation

This directory is the single source of truth for the **COAX V1** UI/UX design system, Figma architecture, motion language, visual assets, performance targets, and Next.js 15 / Tailwind CSS v4 frontend implementation.

## Document Index

| # | File | Purpose |
|---|---|---|
| 01 | [01-project-design-brief.md](./01-project-design-brief.md) | Project overview, scope, technical stack, and design constraints |
| 02 | [02-design-objectives.md](./02-design-objectives.md) | Usability, clinical safety, trust, and conversion goals |
| 03 | [03-target-users-and-personas.md](./03-target-users-and-personas.md) | All 9 COAX roles, responsibilities, and UX needs |
| 04 | [04-user-journeys-and-flows.md](./04-user-journeys-and-flows.md) | End-to-end onboarding, booking, clinical, and admin flows |
| 05 | [05-information-architecture.md](./05-information-architecture.md) | 7 separated environments, role-filtered nav, and route map |
| 06 | [06-visual-design-direction.md](./06-visual-design-direction.md) | Healthcare-grade minimalist SaaS visual identity |
| 07 | [07-color-system.md](./07-color-system.md) | Fixed COAX palette + themeable `--clinic-primary` tokens |
| 08 | [08-typography-system.md](./08-typography-system.md) | Inter type scale, weights, line heights, and clinic font options |
| 09 | [09-spacing-and-layout-system.md](./09-spacing-and-layout-system.md) | 4px grid, containers, shells, radii, and elevation |
| 10 | [10-component-design-system.md](./10-component-design-system.md) | Reusable UI primitives, clinical components, and states |
| 11 | [11-page-and-screen-specifications.md](./11-page-and-screen-specifications.md) | Templates, states, and screen-by-screen specs |
| 12 | [12-interaction-and-animation-guidelines.md](./12-interaction-and-animation-guidelines.md) | Core interaction patterns, validation, and feedback |
| 13 | [13-responsive-design-guidelines.md](./13-responsive-design-guidelines.md) | Breakpoints and adaptive behavior for desktop, tablet, mobile |
| 14 | [14-accessibility-guidelines.md](./14-accessibility-guidelines.md) | WCAG 2.2 AA compliance, focus, contrast, and clinical safety |
| 15 | [15-icons-images-and-assets.md](./15-icons-images-and-assets.md) | Iconography rules, uploads, and media handling |
| 16 | [16-figma-design-guidelines.md](./16-figma-design-guidelines.md) | Figma file structure, variables, components, and prototyping |
| 17 | [17-frontend-implementation-guidelines.md](./17-frontend-implementation-guidelines.md) | Next.js 15 + React 19 + Tailwind v4 design-to-code rules |
| 18 | [18-design-quality-checklist.md](./18-design-quality-checklist.md) | Pre-release design, accessibility, and code QA checklist |
| 19 | [19-animation-and-motion-system.md](./19-animation-and-motion-system.md) | Motion tokens, easing curves, micro-interactions, reduced motion |
| 20 | [20-graphics-and-visual-assets.md](./20-graphics-and-visual-assets.md) | SVG vector style, empty states, and image optimization |
| 21 | [21-loading-and-performance-guidelines.md](./21-loading-and-performance-guidelines.md) | Core Web Vitals (LCP, INP, CLS), skeletons, and fast navigation |
| — | [design-tokens.json](./design-tokens.json) | Machine-readable design, motion, and layout tokens |

## Workflow Gate
1. **Approved Documentation (`docs/ui-ux/`)** → 2. **Figma Design** → 3. **Frontend Implementation (`src/`)** → 4. **Browser Visual & Performance QA**.
