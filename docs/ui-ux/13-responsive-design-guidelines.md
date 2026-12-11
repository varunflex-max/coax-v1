# 13 — Responsive Design Guidelines

## 1. Breakpoints (Tailwind CSS v4)
| Tier | Width | Admin Portal (`/admin`) | Public Website (`<slug>.coax.com`) | Tables & Forms |
|---|---|---|---|---|
| **Mobile** | `< 768px` (`default`) | Top bar + slide-over nav drawer (`>= 44px` touch targets) | Single-column stack + sticky bottom `Book Appointment` bar | DataTables convert to stacked summary cards; full-width `44px` inputs |
| **Tablet** | `768px–1023px` (`md:`) | Collapsible drawer sidebar + fluid main area | 2-column Treatment & Dentist grids | 2-column form grids; horizontal scroll wrapper if dense |
| **Laptop / Desktop** | `1024px–1279px` (`lg:`) | Fixed `240px` sidebar + fluid main (`max-w-7xl`) | 3-column grids, horizontal top nav | Full multi-column DataTable with inline actions |
| **Large Desktop** | `>= 1280px` (`xl:`) | `1280px` max container centered | `1152px` max container centered | 2-column dashboard split (Schedule + Activity Feed) |

## 2. Mobile-Usable & Minimal Button Rules
- **One Primary Action Per View:** Never scatter competing primary buttons across different sections. On mobile (`< 768px`), keep **one** predictable primary CTA in a sticky bottom bar (e.g., `Book Appointment`, `Confirm Booking`, `Save Clinical Visit`) or top-right header (`+ New`), so users never hunt for buttons.
- **No Crowded Card Buttons:** Mobile treatment cards, appointment rows, and clinic cards use a single clear tap target (`>= 44px` height) or a single primary action + compact `⋯` menu—never 3–4 side-by-side buttons.
- **Stacked Cards Over Tables:** Never shrink desktop tables into unreadable horizontal squeezes on mobile; render semantic stacked cards (`md:hidden` / `hidden md:block`).
- **Touch Targets:** Minimum `44x44px` hit target on all mobile buttons, slot chips, and nav drawer items.
