"use client";

import * as React from "react";
import Link from "next/link";
import { ScrollReveal } from "@/components/ui/Motion";

const STEPS = [
  {
    step: "01",
    title: "Patient picks a slot",
    detail: "Books 24/7 from your clinic link—no app, no password.",
    expanded:
      "Patients choose a treatment, pick a real-time open slot from your dentist schedules, and receive an instant email confirmation or request receipt.",
    href: "/demo",
    cta: "Try booking flow",
    icon: (
      <svg className="h-4.5 w-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <path d="M16 2v4M8 2v4M3 10h18" />
      </svg>
    ),
  },
  {
    step: "02",
    title: "Smart queue sorts it",
    detail: "Cleanings confirm instantly. Complex visits wait for approval.",
    expanded:
      "Routine treatments auto-confirm into the day's queue while complex procedures land in Pending so your front desk controls chair time.",
    href: "/onboarding/owner",
    cta: "Open queue portal",
    icon: (
      <svg className="h-4.5 w-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 6h16M4 12h10M4 18h7" />
        <path d="M16 15l2 2 4-4" />
      </svg>
    ),
  },
  {
    step: "03",
    title: "Desk checks them in",
    detail: "One tap updates arrival so the dentist is ready on time.",
    expanded:
      "Reception taps Check in when the patient arrives. The assigned dentist immediately sees their patient ready without phone calls or paper slips.",
    href: "/onboarding/staff",
    cta: "Staff join flow",
    icon: (
      <svg className="h-4.5 w-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
        <circle cx="12" cy="7" r="4" />
      </svg>
    ),
  },
  {
    step: "04",
    title: "Dentist signs the note",
    detail: "Allergy warnings stay pinned above every chart tab.",
    expanded:
      "Dentists record structured SOAP visits with patient allergies and medical conditions permanently pinned above every tab—never visible to reception.",
    href: "/settings/security",
    cta: "Security & RBAC",
    icon: (
      <svg className="h-4.5 w-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 20h9" />
        <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
      </svg>
    ),
  },
] as const;

export function WorkflowTimeline() {
  const [activeStep, setActiveStep] = React.useState<string>("01");
  const currentIndex = Math.max(
    0,
    STEPS.findIndex((s) => s.step === activeStep),
  );
  const current = STEPS[currentIndex] ?? STEPS[0];
  const progressScale = (currentIndex + 1) / STEPS.length;

  return (
    <div>
      {/* Subtle drawn progress track connecting workflow steps */}
      <div
        aria-hidden="true"
        className="mt-6 hidden h-[2px] w-full overflow-hidden rounded-full bg-coax-border/50 lg:block"
      >
        <div
          className="h-full w-full origin-left rounded-full bg-coax-primary transition-transform duration-[520ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
          style={{ transform: `scaleX(${progressScale})` }}
        />
      </div>

      <ol className="mt-4 grid gap-3 sm:grid-cols-2 lg:mt-4 lg:grid-cols-4 lg:gap-3.5">
        {STEPS.map((item, idx) => {
          const isActive = item.step === activeStep;
          return (
            <ScrollReveal key={item.step} delayMs={idx * 100}>
              <li className="h-full">
                <button
                  type="button"
                  onClick={() => setActiveStep(item.step)}
                  aria-pressed={isActive}
                  className={`coax-glass-card coax-smooth-pop flex h-full w-full cursor-pointer flex-col rounded-2xl border p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary sm:p-5 ${
                    isActive
                      ? "border-coax-primary/50 ring-1 ring-coax-primary/25"
                      : "border-white/75"
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <div
                      className={`flex h-8.5 w-8.5 items-center justify-center rounded-xl transition-colors ${
                        isActive
                          ? "bg-coax-primary text-white"
                          : "coax-glass-icon text-coax-primary"
                      }`}
                    >
                      {item.icon}
                    </div>
                    <span className="text-[11px] font-medium text-coax-subtle tabular-nums">
                      {item.step}
                    </span>
                  </div>
                  <h3 className="font-sans mt-3.5 text-[14px] font-semibold tracking-[-0.01em] text-coax-text">
                    {item.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-coax-muted">
                    {item.detail}
                  </p>
                </button>
              </li>
            </ScrollReveal>
          );
        })}
      </ol>

      <div
        key={current.step}
        className="coax-glass-panel coax-chip-panel-in mt-3.5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3.5"
      >
        <div className="min-w-0 flex-1">
          <p className="font-sans text-[11px] font-semibold text-coax-primary">
            Step {current.step} · {current.title}
          </p>
          <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-coax-muted">
            {current.expanded}
          </p>
        </div>
        <Link
          href={current.href}
          className="coax-arrow-nudge coax-glass-btn inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-coax-primary px-4 py-1.5 font-sans text-xs font-medium text-white hover:bg-coax-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary focus-visible:ring-offset-2 sm:min-h-8"
        >
          <span>{current.cta}</span>
          <span aria-hidden="true">→</span>
        </Link>
      </div>
    </div>
  );
}
