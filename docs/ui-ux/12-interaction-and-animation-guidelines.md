# 12 — Interaction and Animation Guidelines

## 1. Form & Validation Behavior
- **Client + Server Validation:** Validate with Zod on blur/submit; display inline field errors below the input linked via `aria-describedby`, plus a top summary `Alert` if submission fails.
- **Auth & Staff Code Errors:** Generic auth failures (*"Invalid email or password"*); explicit staff code failures (*"This registration code is invalid, expired, or already used."*).
- **Preserve User Input:** Never clear form fields on network, `23P01` slot conflict, or upload errors.

## 2. Search, Filtering & Destructive Actions
- **Debounced Search:** `300ms` debounce on patient, clinic, and appointment search inputs; update URL query params or client state without full-page reloads.
- **Destructive Confirmations:** Cancel Appointment, Revoke Staff Code, Deactivate Staff, and Suspend Clinic require a `ConfirmDialog` explaining the consequence.
- **Interaction States:** Every clickable control must define `:hover`, `:focus-visible`, `:active`, and `:disabled` states. See [19-animation-and-motion-system.md](./19-animation-and-motion-system.md) for timing and easing tokens.
