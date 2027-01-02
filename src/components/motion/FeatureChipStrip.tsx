"use client";

import * as React from "react";
import Link from "next/link";

const FEATURES = [
  {
    id: "multi-clinic",
    label: "Multi-clinic switching",
    summary:
      "Manage up to 5 dental practices from one owner login with strict database-level isolation between locations.",
    href: "/onboarding/owner",
    cta: "Owner portal",
  },
  {
    id: "soap",
    label: "SOAP clinical notes",
    summary:
      "Structured Subjective, Objective, Assessment, and Plan notes visible only to dentists and authorized clinical roles.",
    href: "/workflow",
    cta: "See workflow",
  },
  {
    id: "allergies",
    label: "Pinned allergy alerts",
    summary:
      "Patient allergies and medical warnings remain pinned above every chart tab so critical safety context never hides.",
    href: "/features",
    cta: "See platform",
  },
  {
    id: "booking",
    label: "Instant & approval booking",
    summary:
      "Routine cleanings confirm automatically from live dentist schedules; complex procedures route to front-desk approval.",
    href: "/demo",
    cta: "Try booking flow",
  },
  {
    id: "staff-codes",
    label: "One-time staff codes",
    summary:
      "Invite dentists and receptionists with single-use, role-bound codes so permissions can never be self-elevated.",
    href: "/onboarding/staff",
    cta: "Open staff join",
  },
  {
    id: "wcag",
    label: "WCAG 2.2 AA",
    summary:
      "Accessible contrast, keyboard navigation, visible focus states, 44px mobile touch targets, and reduced-motion support.",
    href: "/settings/security",
    cta: "Account security",
  },
] as const;

export function FeatureChipStrip() {
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const active = FEATURES.find((f) => f.id === activeId) ?? null;

  return (
    <div className="mx-auto max-w-6xl px-4 pt-7 sm:px-6 sm:pt-9 lg:px-8">
      <div
        role="tablist"
        aria-label="Platform capabilities"
        className="flex flex-wrap items-center justify-center gap-2"
      >
        {FEATURES.map((chip) => {
          const isActive = chip.id === activeId;
          return (
            <button
              key={chip.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveId(isActive ? null : chip.id)}
              className={`coax-apple-badge inline-flex min-h-11 cursor-pointer items-center rounded-full border px-3.5 py-1 font-display text-[11px] font-medium transition-colors duration-[260ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary focus-visible:ring-offset-2 sm:min-h-7 sm:px-3 ${
                isActive
                  ? "border-coax-primary bg-coax-primary text-white"
                  : "border-white/75 bg-white/62 text-[#123530] hover:bg-white/85"
              }`}
            >
              {chip.label}
            </button>
          );
        })}
      </div>

      {active && (
        <div
          key={active.id}
          role="tabpanel"
          className="coax-glass-panel coax-chip-panel-in animate-coax-fade-up mx-auto mt-3 flex max-w-2xl flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]"
        >
          <div className="min-w-0 flex-1">
            <p className="font-sans text-[13px] font-medium text-coax-text">
              {active.label}
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-coax-muted">
              {active.summary}
            </p>
          </div>
          <Link
            href={active.href}
            className="coax-arrow-nudge coax-glass-btn inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full bg-coax-primary px-4 py-1.5 font-sans text-xs font-medium text-white hover:bg-coax-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary focus-visible:ring-offset-2 sm:min-h-7 sm:px-3.5"
          >
            <span>{active.cta}</span>
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      )}
    </div>
  );
}
