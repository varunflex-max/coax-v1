import Link from "next/link";
import { AppHeader } from "@/components/shell/AppHeader";
import { AmbientTealWash, MotionProgressBar, ScrollReveal } from "@/components/ui/Motion";
import { SUBSCRIPTION_PLANS } from "@/modules/contracts";

const CAPABILITIES = [
  {
    number: "01",
    title: "Daily booking queue",
    body: "Requests from your clinic website arrive grouped by day. Front-desk teams approve, assign a dentist, check patients in, and close the visit from one calm queue.",
    tag: "Operations",
    icon: (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <path d="M16 2v4M8 2v4M3 10h18" />
        <path d="M8 14h3M8 18h6" />
      </svg>
    ),
  },
  {
    number: "02",
    title: "Safety-first patient records",
    body: "Demographics, appointment history, and SOAP clinical visits live together — with allergy and medical-condition alerts pinned above every tab.",
    tag: "Clinical Safety",
    icon: (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        <path d="M12 8v4M12 16h.01" />
      </svg>
    ),
  },
  {
    number: "03",
    title: "Self-booking clinic website",
    body: "Every clinic gets its own branded site and treatment catalogue. Instant treatments confirm automatically; complex visits wait for front-desk approval.",
    tag: "Patient Growth",
    icon: (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
      </svg>
    ),
  },
];

const FEATURE_CHIPS = [
  "Multi-clinic switching",
  "SOAP clinical visits",
  "Pinned allergy alerts",
  "Instant & approval booking",
  "One-time staff codes",
  "WCAG 2.2 AA",
];

const ROLE_NOTES = [
  {
    role: "Owner & Manager",
    badge: "Full control",
    tone: "bg-coax-text text-white border-coax-text",
    detail: "Manage staff access, dentist schedules, website branding, treatments, and billing across up to 5 clinics.",
    access: ["Appointments", "Patients", "Schedules", "Staff & Billing"],
  },
  {
    role: "Front Desk",
    badge: "Operations",
    tone: "bg-coax-surface-muted text-coax-text border-coax-border-strong",
    detail: "Handle approvals, check-ins, patient registration, and contact details. Clinical visit notes stay strictly hidden.",
    access: ["Booking Queue", "Check-in", "Patient Info", "No Clinical Notes"],
  },
  {
    role: "Dentist & Clinical Team",
    badge: "Clinical",
    tone: "bg-coax-primary-tint text-coax-primary border-coax-primary/20",
    detail: "View assigned schedules, open patient charts with pinned allergy alerts, and record structured SOAP visits.",
    access: ["My Schedule", "Patient Charts", "Allergy Alerts", "SOAP Visits"],
  },
];

const WORKFLOW_STEPS = [
  {
    step: "01",
    title: "Patient books online",
    detail: "From your branded clinic URL, 24/7 on mobile or desktop with no required account.",
  },
  {
    step: "02",
    title: "Queue routes by treatment",
    detail: "Instant-book slots confirm immediately; complex procedures enter front-desk approval.",
  },
  {
    step: "03",
    title: "Front desk checks in",
    detail: "One click updates arrival status and keeps the assigned dentist aligned.",
  },
  {
    step: "04",
    title: "Dentist records SOAP note",
    detail: "Allergy and medical warnings remain pinned above every chart tab.",
  },
];

const PRICE_ROWS: Record<string, { headline: string; breakdown: string; features: string[] }> = {
  trial: {
    headline: "$0",
    breakdown: "No card required · explore every feature",
    features: [
      "1 clinic full access for 7 days",
      "Branded clinic website & booking",
      "Patient records & pinned allergy alerts",
      "Role-based staff invitations",
    ],
  },
  monthly: {
    headline: "$59",
    breakdown: "1 clinic $59 · 2 $79 · 3 $99 · 4–5 $110 / mo",
    features: [
      "Everything in the free trial",
      "Up to 5 isolated clinics on one account",
      "SOAP clinical visits with strict RBAC",
      "Automatic reminders & email receipts",
    ],
  },
  six_month: {
    headline: "$329",
    breakdown: "1 clinic $329 · 2–5 clinics $399 / 6 mo",
    features: [
      "Full 6-month uninterrupted access",
      "Significant multi-clinic savings",
      "Priority operational continuity",
      "Cancel or upgrade tier anytime",
    ],
  },
};

const QUEUE_PREVIEW = [
  { time: "09:30", name: "Routine Cleaning", doctor: "Dr. Chen", status: "Checked In", tone: "success" as const },
  { time: "10:15", name: "Crown Consultation", doctor: "Dr. Patel", status: "Pending", tone: "warning" as const },
  { time: "11:00", name: "Whitening Review", doctor: "Dr. Miller", status: "Confirmed", tone: "info" as const },
];

export default function HomePage() {
  return (
    <div className="min-h-screen bg-coax-bg text-coax-text">
      <div className="coax-hero-backdrop relative overflow-x-clip border-b border-coax-border">
        <AmbientTealWash variant="hero" />
        <div className="relative z-10">
        <AppHeader />

        <main>
          {/* Asymmetric Bento Hero (Solma Health + BioIdea inspired) */}
          <section className="mx-auto max-w-6xl px-4 pt-12 pb-14 sm:px-6 sm:pt-16 sm:pb-20">
            <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,1.06fr)_minmax(0,0.94fr)] lg:gap-12">
              <div className="coax-layer-panel coax-delay-1">
                <div className="inline-flex items-center gap-2 rounded-full border border-coax-primary/20 bg-coax-surface/90 px-3.5 py-1.5 text-xs font-semibold text-coax-primary shadow-2xs">
                  <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-coax-primary" />
                  Multi-tenant Dental Clinic SaaS
                </div>

                <h1 className="font-display mt-5 text-4xl font-semibold leading-[1.08] tracking-[-0.025em] text-coax-text sm:text-[3.5rem]">
                  Run your dental clinic from one{" "}
                  <span className="font-editorial font-normal italic text-coax-primary">
                    calm
                  </span>{" "}
                  workspace.
                </h1>

                <p className="mt-5 max-w-xl text-base leading-relaxed text-coax-muted sm:text-lg">
                  Online bookings, safety-first patient charts, SOAP clinical
                  notes, role-based staff access, and your public clinic
                  website — engineered for one practice or five, with strict
                  tenant isolation.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-3">
                  <Link
                    href="/onboarding/owner"
                    className="coax-arrow-nudge inline-flex h-12 items-center gap-2.5 rounded-full bg-coax-primary py-1.5 pr-2 pl-6 text-sm font-semibold text-white shadow-sm transition-[background-color,box-shadow,transform] duration-150 hover:bg-coax-primary-hover hover:shadow-md active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary focus-visible:ring-offset-2"
                  >
                    <span>Start 7-day free trial</span>
                    <span
                      aria-hidden="true"
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-white/18"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M7 17L17 7M8 7h9v9" />
                      </svg>
                    </span>
                  </Link>
                  <Link
                    href="/site/brightsmile"
                    className="inline-flex h-12 items-center justify-center rounded-full border border-coax-border-input bg-coax-surface px-6 text-sm font-semibold text-coax-text shadow-2xs transition-[background-color,border-color,transform] duration-150 hover:border-coax-border-strong hover:bg-coax-bg active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary focus-visible:ring-offset-2"
                  >
                    View example site
                  </Link>
                </div>

                {/* Compact hero proof row */}
                <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-coax-subtle">
                  <span className="inline-flex items-center gap-1.5">
                    <svg aria-hidden="true" className="h-3.5 w-3.5 text-coax-success" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M5 12l5 5L20 7" />
                    </svg>
                    No card required
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <svg aria-hidden="true" className="h-3.5 w-3.5 text-coax-success" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M5 12l5 5L20 7" />
                    </svg>
                    WCAG 2.2 AA accessible
                  </span>
                  <Link
                    href="/onboarding/staff"
                    className="font-semibold text-coax-primary underline decoration-coax-primary/35 underline-offset-4 hover:decoration-coax-primary"
                  >
                    Have a staff join code?
                  </Link>
                </div>
              </div>

              {/* Bento Visual Stack — Layer-by-Layer entrance, settles rock-solid */}
              <div aria-hidden="true" className="space-y-3.5">
                {/* Layer 2: Metric bento pair */}
                <div className="grid grid-cols-2 gap-3.5">
                  <div className="coax-layer-card coax-delay-2 rounded-3xl bg-coax-text p-5 text-white shadow-[var(--coax-shadow-float)]">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-white/65">
                      Multi-clinic scale
                    </p>
                    <p className="mt-2 text-3xl font-bold tracking-tight tabular-nums">
                      Up to 5
                    </p>
                    <p className="mt-1 text-xs text-white/75">
                      Strictly isolated clinics per owner account
                    </p>
                  </div>
                  <div className="coax-layer-card coax-delay-3 rounded-3xl border border-coax-border bg-coax-surface p-5 shadow-[var(--coax-shadow-card)]">
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-coax-primary">
                        Chair flow
                      </p>
                      <span className="rounded-full bg-coax-success-bg px-2 py-0.5 text-[10px] font-semibold text-coax-success">
                        Live queue
                      </span>
                    </div>
                    <p className="mt-2 text-3xl font-bold tracking-tight tabular-nums text-coax-text">
                      94%
                    </p>
                    <MotionProgressBar percent={94} tone="primary" className="mt-2.5" label="Illustrative queue utilization" />
                  </div>
                </div>

                {/* Layer 3: Main preview panel (settles cleanly, zero idle bobbing) */}
                <div className="coax-layer-panel coax-delay-4 rounded-3xl border border-coax-border bg-coax-surface p-5 shadow-[var(--coax-shadow-modal)]">
                  <div className="flex items-center justify-between border-b border-coax-border pb-3">
                    <div className="flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-coax-border-strong" />
                      <span className="h-2.5 w-2.5 rounded-full bg-coax-border-strong" />
                      <span className="h-2.5 w-2.5 rounded-full bg-coax-border-strong" />
                    </div>
                    <span className="rounded-full bg-coax-bg px-3 py-0.5 text-[11px] font-medium text-coax-muted">
                      clinic.coax.com / admin
                    </span>
                  </div>

                  {/* Pinned Allergy Alert Banner preview */}
                  <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-coax-danger-border bg-coax-danger-bg px-3.5 py-2.5 text-xs text-coax-danger">
                    <svg className="mt-0.5 h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                      <circle cx="12" cy="12" r="9" />
                      <path d="M12 8v4M12 16h.01" />
                    </svg>
                    <div>
                      <p className="font-semibold">Clinical Safety Summary</p>
                      <p className="mt-0.5 opacity-90">
                        Pinned above every patient tab · Allergies &amp; conditions
                      </p>
                    </div>
                  </div>

                  {/* Daily Queue preview */}
                  <div className="mt-4">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold text-coax-text">
                        Today&apos;s Queue
                      </p>
                      <span className="rounded-full bg-coax-primary-tint px-2.5 py-0.5 text-[10px] font-semibold text-coax-primary">
                        Illustrative preview
                      </span>
                    </div>
                    <ul className="mt-2.5 space-y-2">
                      {QUEUE_PREVIEW.map((item, idx) => {
                        const badgeStyle =
                          item.tone === "success"
                            ? "bg-coax-success-bg text-coax-success border-coax-success-border"
                            : item.tone === "warning"
                              ? "bg-coax-warning-bg text-coax-warning border-coax-warning-border"
                              : "bg-coax-info-bg text-coax-info border-coax-info-border";
                        return (
                          <li
                            key={item.time}
                            style={{ animationDelay: `${380 + idx * 75}ms` }}
                            className="coax-layer-row flex items-center justify-between gap-3 rounded-2xl border border-coax-border bg-coax-bg/60 px-3.5 py-2.5"
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <span className="rounded-lg bg-coax-surface px-2 py-1 text-[11px] font-semibold tabular-nums text-coax-text shadow-2xs">
                                {item.time}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate text-xs font-semibold text-coax-text">
                                  {item.name}
                                </p>
                                <p className="truncate text-[11px] text-coax-subtle">
                                  {item.doctor}
                                </p>
                              </div>
                            </div>
                            <span
                              className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${badgeStyle}`}
                            >
                              <span className="h-1.5 w-1.5 rounded-full bg-current" />
                              {item.status}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </div>
              </div>
            </div>

            {/* Category pill strip (BioIdea inspired) */}
            <div className="mt-12 flex flex-wrap items-center justify-center gap-2 border-t border-coax-border/80 pt-7">
              {FEATURE_CHIPS.map((chip) => (
                <span
                  key={chip}
                  className="inline-flex items-center rounded-full border border-coax-border bg-coax-surface/90 px-4 py-1.5 text-xs font-medium text-coax-muted shadow-2xs"
                >
                  {chip}
                </span>
              ))}
            </div>
          </section>
        </main>
        </div>
      </div>

      {/* Editorial contrast statement (Solma Health inspired) */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
        <ScrollReveal>
          <div className="grid gap-6 md:grid-cols-[12rem_minmax(0,1fr)] md:items-start">
            <div className="text-xs font-semibold uppercase tracking-wider text-coax-subtle">
              <p className="text-coax-primary">Built for clinics</p>
              <p className="mt-1 font-normal normal-case text-coax-muted">
                Safety &amp; clarity first
              </p>
            </div>
            <p className="font-display max-w-3xl text-2xl font-medium leading-[1.3] tracking-[-0.015em] text-coax-text sm:text-[2rem]">
              Modern dental operations shouldn&apos;t rely on fragile spreadsheets.{" "}
              <span className="text-coax-subtle">
                COAX brings online bookings, allergy-safe patient records, and role-enforced clinical notes into one dependable platform.
              </span>
            </p>
          </div>
        </ScrollReveal>
      </section>

      {/* Capabilities Bento */}
      <section
        aria-labelledby="capabilities-heading"
        className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 sm:pb-24"
      >
        <ScrollReveal>
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-coax-primary">
              Core platform
            </p>
            <h2
              id="capabilities-heading"
              className="font-display mt-2 text-2xl font-semibold leading-[1.12] tracking-[-0.02em] text-coax-text sm:text-4xl"
            >
              Everything a modern dental clinic runs on
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-coax-muted sm:text-base">
              Purpose-built workflows for front desk coordinators, dentists, and
              patients — without bloated enterprise clutter.
            </p>
          </div>
        </ScrollReveal>

        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {CAPABILITIES.map((item, idx) => (
            <ScrollReveal key={item.title} delayMs={idx * 70}>
              <article className="coax-card-interactive flex h-full flex-col rounded-3xl border border-coax-border bg-coax-surface p-6 sm:p-7">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-coax-primary-tint text-coax-primary">
                    {item.icon}
                  </div>
                  <span className="rounded-full bg-coax-surface-muted px-2.5 py-1 text-[11px] font-semibold text-coax-subtle tabular-nums">
                    {item.number} · {item.tag}
                  </span>
                </div>
                <h3 className="mt-6 text-lg font-semibold tracking-tight text-coax-text">
                  {item.title}
                </h3>
                <p className="mt-2 flex-1 text-sm leading-relaxed text-coax-muted">
                  {item.body}
                </p>
              </article>
            </ScrollReveal>
          ))}
        </div>
      </section>

      {/* Atmospheric Workflow Showcase */}
      <section className="coax-atmosphere-panel border-y border-coax-border">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
          <ScrollReveal>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-coax-primary">
                  How it flows
                </p>
                <h2
                  id="workflow-heading"
                  className="mt-2 text-2xl font-bold tracking-tight text-coax-text sm:text-3xl"
                >
                  From online booking to signed clinical note
                </h2>
              </div>
              <Link
                href="/site/brightsmile/book"
                className="coax-arrow-nudge inline-flex items-center gap-1.5 rounded-full border border-coax-primary/20 bg-coax-surface px-4 py-2 text-xs font-semibold text-coax-primary shadow-2xs transition-colors hover:bg-coax-bg"
              >
                <span>Try the booking flow</span>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M7 17L17 7M8 7h9v9" />
                </svg>
              </Link>
            </div>
          </ScrollReveal>

          <ol className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {WORKFLOW_STEPS.map((item, idx) => (
              <ScrollReveal key={item.step} delayMs={idx * 65}>
                <li className="flex h-full flex-col rounded-3xl border border-coax-border/90 bg-coax-surface/95 p-5 shadow-[var(--coax-shadow-card)]">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-coax-primary text-xs font-bold tabular-nums text-white">
                    {item.step}
                  </span>
                  <h3 className="mt-4 text-sm font-semibold text-coax-text">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-coax-muted">
                    {item.detail}
                  </p>
                </li>
              </ScrollReveal>
            ))}
          </ol>
        </div>
      </section>

      {/* Role-Based Access */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
        <ScrollReveal>
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-coax-primary">
              Built-in privacy &amp; RBAC
            </p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-coax-text sm:text-3xl">
              Every role sees only what it should
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-coax-muted sm:text-base">
              Permissions are enforced at both the interface and API layers —
              Receptionists never see clinical visit notes, and platform
              operators never see patient records.
            </p>
          </div>
        </ScrollReveal>

        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {ROLE_NOTES.map((note, idx) => (
            <ScrollReveal key={note.role} delayMs={idx * 70}>
              <div className="flex h-full flex-col rounded-3xl border border-coax-border bg-coax-surface p-6 coax-card-shadow">
                <span
                  className={`inline-flex w-fit items-center rounded-full border px-3 py-1 text-[11px] font-semibold ${note.tone}`}
                >
                  {note.badge}
                </span>
                <h3 className="mt-4 text-lg font-semibold text-coax-text">
                  {note.role}
                </h3>
                <p className="mt-2 flex-1 text-sm leading-relaxed text-coax-muted">
                  {note.detail}
                </p>
                <div className="mt-5 flex flex-wrap gap-1.5 border-t border-coax-border pt-4">
                  {note.access.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full bg-coax-bg px-2.5 py-1 text-[11px] font-medium text-coax-subtle"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            </ScrollReveal>
          ))}
        </div>
      </section>

      {/* Pricing (DATA1 inspired elevated center tier) */}
      <section
        id="pricing"
        aria-labelledby="pricing-heading"
        className="border-t border-coax-border bg-coax-surface"
      >
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
          <ScrollReveal>
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-xs font-semibold uppercase tracking-wider text-coax-primary">
                Transparent pricing
              </p>
              <h2
                id="pricing-heading"
                className="font-display mt-2 text-2xl font-semibold tracking-[-0.02em] text-coax-text sm:text-4xl"
              >
                Simple plans in USD
              </h2>
              <p className="mt-3 text-sm text-coax-muted sm:text-base">
                Up to 5 clinics per account. No hidden per-seat fees.
              </p>
            </div>
          </ScrollReveal>

          <div className="mt-12 grid items-stretch gap-5 md:grid-cols-3">
            {SUBSCRIPTION_PLANS.map((plan, idx) => {
              const isHighlighted = plan.id === "monthly";
              const isTrial = plan.id === "trial";
              const priceInfo = PRICE_ROWS[plan.id] ?? {
                headline: plan.priceSummary,
                breakdown: "",
                features: [],
              };
              return (
                <ScrollReveal key={plan.id} delayMs={idx * 70}>
                  <div
                    className={`flex h-full flex-col overflow-hidden rounded-3xl border transition-[box-shadow,transform] duration-200 hover:-translate-y-1 ${
                      isHighlighted
                        ? "border-coax-primary bg-coax-surface shadow-[var(--coax-shadow-float)] ring-1 ring-coax-primary/20"
                        : "border-coax-border bg-coax-bg/40 shadow-[var(--coax-shadow-card)]"
                    }`}
                  >
                    <div
                      className={`p-6 sm:p-7 ${
                        isHighlighted
                          ? "bg-coax-primary text-white"
                          : "bg-coax-surface border-b border-coax-border"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h3
                          className={`text-base font-semibold ${
                            isHighlighted ? "text-white" : "text-coax-text"
                          }`}
                        >
                          {plan.label}
                        </h3>
                        {isHighlighted && (
                          <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-coax-primary">
                            Best value
                          </span>
                        )}
                      </div>
                      <p
                        className={`mt-1 text-xs ${
                          isHighlighted ? "text-white/80" : "text-coax-subtle"
                        }`}
                      >
                        {plan.durationLabel} · Up to {plan.maxClinics} clinic
                        {plan.maxClinics > 1 ? "s" : ""}
                      </p>

                      <div className="mt-6">
                        <p
                          className={`text-4xl font-bold tracking-tight tabular-nums ${
                            isHighlighted ? "text-white" : "text-coax-text"
                          }`}
                        >
                          {priceInfo.headline}
                          {!isTrial && (
                            <span
                              className={`ml-1.5 text-sm font-normal ${
                                isHighlighted ? "text-white/75" : "text-coax-subtle"
                              }`}
                            >
                              starting
                            </span>
                          )}
                        </p>
                        <p
                          className={`mt-2 text-xs leading-relaxed ${
                            isHighlighted ? "text-white/85" : "text-coax-muted"
                          }`}
                        >
                          {priceInfo.breakdown}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-1 flex-col p-6 sm:p-7">
                      <ul className="space-y-2.5 text-sm text-coax-muted">
                        {priceInfo.features.map((feat) => (
                          <li key={feat} className="flex items-start gap-2.5">
                            <svg
                              aria-hidden="true"
                              className="mt-0.5 h-4 w-4 shrink-0 text-coax-primary"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2.4"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <path d="M5 12l5 5L20 7" />
                            </svg>
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>

                      <div className="mt-auto pt-8">
                        <Link
                          href="/onboarding/owner"
                          className={`coax-arrow-nudge inline-flex h-11 w-full items-center justify-center gap-2 rounded-full text-sm font-semibold transition-[background-color,box-shadow,transform] duration-150 active:scale-[0.98] ${
                            isHighlighted
                              ? "bg-coax-primary text-white shadow-xs hover:bg-coax-primary-hover hover:shadow-md"
                              : "border border-coax-border-input bg-coax-surface text-coax-text hover:border-coax-border-strong hover:bg-coax-bg"
                          }`}
                        >
                          <span>{isTrial ? "Start free trial" : "Choose plan"}</span>
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M5 12h14M13 5l7 7-7 7" />
                          </svg>
                        </Link>
                      </div>
                    </div>
                  </div>
                </ScrollReveal>
              );
            })}
          </div>

          <p className="mt-8 text-center text-xs text-coax-subtle">
            Monthly plans renew automatically; 6-month plans renew manually.
            Card payments are processed by Razorpay; COAX never stores card details.
          </p>
        </div>
      </section>

      {/* Bottom CTA — deep obsidian anchor moment */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
        <ScrollReveal>
          <div className="coax-obsidian-panel relative overflow-hidden rounded-[2rem] border border-white/10 px-6 py-12 text-center shadow-[var(--coax-shadow-float)] sm:px-12 sm:py-16">
            <AmbientTealWash variant="section" />
            <div className="relative z-10">
            <p className="text-xs font-semibold uppercase tracking-wider text-white/60">
              Get started in minutes
            </p>
            <h2 className="font-display mt-2 text-2xl font-semibold tracking-[-0.02em] text-white sm:text-4xl">
              Ready to streamline your practice?
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-white/75 sm:text-base">
              Launch your clinic website, invite your staff with one-time join
              codes, and start accepting online bookings today.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/onboarding/owner"
                className="coax-arrow-nudge inline-flex h-12 items-center gap-2 rounded-full bg-white px-7 text-sm font-semibold text-coax-text shadow-sm transition-[background-color,box-shadow,transform] duration-150 hover:bg-coax-bg active:scale-[0.98]"
              >
                <span>Create your clinic account</span>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 12h14M13 5l7 7-7 7" />
                </svg>
              </Link>
              <Link
                href="/site/brightsmile"
                className="inline-flex h-12 items-center rounded-full border border-white/25 bg-transparent px-7 text-sm font-semibold text-white transition-colors hover:bg-white/10"
              >
                Explore example site
              </Link>
            </div>
            </div>
          </div>
        </ScrollReveal>
      </section>

      <footer className="border-t border-coax-border bg-coax-surface">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:grid-cols-3 sm:px-6">
          <div>
            <p className="text-sm font-bold text-coax-text">
              COAX <span className="text-coax-primary">V1</span>
            </p>
            <p className="mt-2 max-w-xs text-xs leading-relaxed text-coax-muted">
              Cloud-based, multi-tenant dental clinic management platform for
              websites, bookings, patient records, and clinical workflows.
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-coax-subtle">
              Product
            </p>
            <ul className="mt-3 space-y-2 text-xs text-coax-muted">
              <li>
                <Link href="/onboarding/owner" className="hover:text-coax-text">
                  Clinic Owner / Manager
                </Link>
              </li>
              <li>
                <Link href="/onboarding/staff" className="hover:text-coax-text">
                  Staff Join
                </Link>
              </li>
              <li>
                <Link href="/site/brightsmile" className="hover:text-coax-text">
                  Example Clinic Site
                </Link>
              </li>
              <li>
                <Link href="/platform-admin" className="hover:text-coax-text">
                  Platform Administration
                </Link>
              </li>
            </ul>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-coax-subtle">
              Legal &amp; Security
            </p>
            <ul className="mt-3 space-y-2 text-xs text-coax-muted">
              <li>
                <Link href="/legal/terms" className="hover:text-coax-text">
                  Terms of Service
                </Link>
              </li>
              <li>
                <Link href="/legal/privacy" className="hover:text-coax-text">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link href="/legal/cookies" className="hover:text-coax-text">
                  Cookie Policy
                </Link>
              </li>
              <li>
                <Link href="/settings/security" className="hover:text-coax-text">
                  Account Security
                </Link>
              </li>
            </ul>
          </div>
        </div>
        <div className="border-t border-coax-border">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-coax-subtle sm:px-6">
            <p>COAX V1 · Dental clinic management</p>
            <p>All clinic data is isolated per tenant.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
