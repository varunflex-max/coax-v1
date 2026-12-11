# 02 — Design Objectives

## 1. Primary Design Objectives
1. **Clinical Safety First:** Surface patient allergies (`AllergyAlertBanner`) and medical conditions above all patient tabs so dentists and assistants never miss critical contraindications.
2. **Frictionless Patient Conversion:** Allow guests to book an instant slot in under 60 seconds with clear clinic-timezone indicators and zero account-creation friction.
3. **Strict Role Clarity:** Keep navigation, actions, and sensitive tabs (e.g., `Clinical Visits`, `Subscription & Billing`) strictly filtered by role so users only see what they are authorized to act on.
4. **Multi-Clinic Confidence:** Make the active clinic context unmistakable in `/admin` via a dedicated **Clinic Switcher** visually separated from the **User & Role** menu.
5. **Fast, Calm, Instant-Feeling UI:** Target LCP `<= 2.5s`, INP `<= 200ms`, and CLS `<= 0.1` using skeleton loaders, optimistic feedback where safe, and GPU-composited micro-interactions.

## 2. Anti-Goals
- No decorative clutter, heavy gradients, or distracting continuous animations in clinical workflows.
- No color-only status indicators (every `StatusBadge` pairs color with a text label and dot/icon).
- No full-page reloads on internal admin tab switches, table filters, or slot selection.
