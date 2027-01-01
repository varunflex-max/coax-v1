import type { Metadata } from "next";
import Link from "next/link";
import { AppHeader } from "@/components/shell/AppHeader";
import { SiteFooter } from "@/components/shell/SiteFooter";
import { EditorialLine } from "@/components/motion/HeroStage";
import { WorkflowTimeline } from "@/components/motion/WorkflowTimeline";
import { ScrollReveal } from "@/components/ui/Motion";

export const metadata: Metadata = {
  title: "Workflow — COAX V1 Dental Clinic Platform",
  description:
    "See how every dental visit moves through COAX V1—from 24/7 online booking and smart queue routing to check-in and signed SOAP clinical notes.",
};

const HANDOFF_ROWS = [
  {
    stage: "01 · Online Booking",
    actor: "Patient",
    action: "Selects treatment & live slot on your branded clinic link.",
    privacy: "Public catalogue only; zero internal records exposed.",
  },
  {
    stage: "02 · Queue Routing",
    actor: "COAX Rules",
    action:
      "Cleanings auto-confirm. Complex visits land in Pending for review.",
    privacy: "Clinic-scoped via RLS before entering the day queue.",
  },
  {
    stage: "03 · Front-Desk Check-in",
    actor: "Receptionist",
    action:
      "Approves requests, updates arrival status, and manages contact details.",
    privacy: "Clinical Visits & SOAP notes stay hidden in UI and API.",
  },
  {
    stage: "04 · Clinical Visit",
    actor: "Dentist",
    action:
      "Reviews pinned allergy banner and authors structured SOAP notes.",
    privacy: "Billing & owner-only staff management remain hidden.",
  },
] as const;

export default function WorkflowPage() {
  return (
    <div className="min-h-screen text-coax-text">
      <AppHeader />

      {/* Minimal Hero Reveal (ICOMAT) */}
      <section className="coax-page-backdrop border-b border-coax-border/70">
        <div className="coax-minimal-hero-in mx-auto max-w-6xl px-4 pt-24 pb-10 text-center sm:px-6 sm:pt-28 sm:pb-12 lg:px-8">
          <p className="font-sans text-[11px] font-semibold uppercase tracking-[0.14em] text-coax-primary">
            Visit Workflow
          </p>
          <h1 className="font-hero-display mx-auto mt-2 max-w-3xl text-[2rem] font-bold leading-[1.08] tracking-[-0.032em] text-[#0b1311] sm:text-[2.95rem]">
            <EditorialLine delayMs={100}>
              <span>From first click to</span>
            </EditorialLine>
            <EditorialLine delayMs={240}>
              <span className="text-coax-primary">signed SOAP note.</span>
            </EditorialLine>
          </h1>
          <p className="coax-layer-panel coax-delay-2 mx-auto mt-3.5 max-w-xl font-sans text-[14px] leading-[1.58] text-coax-muted sm:text-[15px]">
            Every handoff between patient, front desk, and dentist stays fast,
            auditable, and strictly role-gated.
          </p>
          <div className="coax-layer-panel coax-delay-3 mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <Link
              href="/demo"
              className="inline-flex h-9.5 items-center gap-1.5 rounded-full bg-coax-primary px-4 font-sans text-xs font-semibold text-white transition-colors hover:bg-coax-primary-hover"
            >
              <span>Try live booking flow</span>
              <span aria-hidden="true">→</span>
            </Link>
            <Link
              href="/pricing"
              className="coax-glass-control inline-flex h-9.5 items-center rounded-full border border-white/85 px-4 font-sans text-xs font-semibold text-[#0b1311] hover:border-coax-border-strong"
            >
              View USD pricing
            </Link>
          </div>
        </div>
      </section>

      <main>
        <section className="coax-atmosphere-panel border-b border-coax-border">
          <div className="mx-auto max-w-6xl px-4 py-11 sm:px-6 sm:py-14 lg:px-8">
            <ScrollReveal>
              <div className="max-w-xl">
                <p className="text-xs font-bold uppercase tracking-[0.08em] text-coax-primary">
                  Interactive Walkthrough
                </p>
                <h2 className="font-sans mt-1 text-2xl font-medium tracking-[-0.025em] text-coax-text sm:text-[1.85rem]">
                  Four steps, zero paper slips.
                </h2>
              </div>
            </ScrollReveal>
            <WorkflowTimeline />
          </div>
        </section>

        {/* Compact Role Handoff Matrix */}
        <section className="mx-auto max-w-6xl px-4 py-11 sm:px-6 sm:py-14 lg:px-8">
          <ScrollReveal>
            <div className="mb-5">
              <p className="text-xs font-bold uppercase tracking-[0.08em] text-coax-primary">
                Handoff Boundaries
              </p>
              <h2 className="font-sans mt-1 text-2xl font-medium tracking-[-0.025em] text-coax-text">
                Who sees what at every step.
              </h2>
            </div>
          </ScrollReveal>

          <div className="coax-glass-panel overflow-x-auto rounded-2xl border">
            <table className="w-full min-w-[600px] text-left text-xs">
              <thead className="border-b border-coax-border/70 bg-white/55 text-[11px] font-semibold uppercase tracking-wider text-coax-subtle">
                <tr>
                  <th className="px-4 py-3">Stage</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Data Boundary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-coax-border/50 text-coax-muted">
                {HANDOFF_ROWS.map((row) => (
                  <tr key={row.stage} className="hover:bg-white/40">
                    <td className="px-4 py-3 font-semibold whitespace-nowrap text-coax-text">
                      {row.stage}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="rounded-full border border-coax-primary/20 bg-coax-primary-tint px-2.5 py-0.5 text-[11px] font-semibold text-coax-primary">
                        {row.actor}
                      </span>
                    </td>
                    <td className="px-4 py-3 leading-relaxed">{row.action}</td>
                    <td className="px-4 py-3 leading-relaxed text-[#24302d]">
                      {row.privacy}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-2.5">
            <Link
              href="/onboarding/owner"
              className="inline-flex h-9.5 items-center rounded-full bg-coax-primary px-5 font-sans text-xs font-semibold text-white hover:bg-coax-primary-hover"
            >
              Create clinic account
            </Link>
            <Link
              href="/onboarding/staff"
              className="coax-glass-control inline-flex h-9.5 items-center rounded-full border border-white/85 px-5 font-sans text-xs font-semibold text-[#0b1311]"
            >
              Have a staff join code?
            </Link>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
