import type { Metadata } from "next";
import Link from "next/link";
import { AppHeader } from "@/components/shell/AppHeader";
import { SiteFooter } from "@/components/shell/SiteFooter";
import { CorePlatformBento } from "@/components/motion/CorePlatformBento";
import { FeatureChipStrip } from "@/components/motion/FeatureChipStrip";
import { EditorialLine } from "@/components/motion/HeroStage";
import { RbacShowcase } from "@/components/motion/RbacShowcase";
import { ScrollReveal } from "@/components/ui/Motion";

export const metadata: Metadata = {
  title: "Features — COAX V1 Dental Clinic Platform",
  description:
    "Explore COAX V1 capabilities: multi-clinic switching, pinned allergy safety alerts, SOAP clinical notes, role-based access, and branded booking sites.",
};

const SAFETY_PILLARS = [
  {
    title: "Tenant Isolation",
    metric: "100% RLS",
    detail:
      "Every clinic query is scoped by database Row-Level Security so Clinic A can never read Clinic B records.",
  },
  {
    title: "Clinical Safety",
    metric: "Always pinned",
    detail:
      "Allergies and medical conditions stay pinned above patient chart tabs for authorized dentists.",
  },
  {
    title: "Accessibility",
    metric: "WCAG 2.2 AA",
    detail:
      "Keyboard navigation, strong contrast ratios, reduced-motion support, and accessible status badges.",
  },
] as const;

export default function FeaturesPage() {
  return (
    <div className="min-h-screen text-coax-text">
      <AppHeader />

      {/* Minimal Hero Reveal (ICOMAT) */}
      <section className="coax-page-backdrop border-b border-coax-border/70">
        <div className="coax-minimal-hero-in mx-auto max-w-6xl px-4 pt-24 pb-10 text-center sm:px-6 sm:pt-28 sm:pb-12 lg:px-8">
          <p className="font-sans text-[11px] font-semibold uppercase tracking-[0.14em] text-coax-primary">
            Platform Features
          </p>
          <h1 className="font-display text-balance mx-auto mt-2 max-w-3xl text-[2rem] font-bold leading-[1.08] tracking-[-0.03em] text-[#0b1311] sm:text-[2.95rem]">
            <EditorialLine delayMs={80}>
              <span>Every clinic tool,</span>
            </EditorialLine>
            <EditorialLine delayMs={160}>
              <span className="text-coax-primary">
                engineered for safety.
              </span>
            </EditorialLine>
          </h1>
          <p className="coax-layer-panel coax-delay-2 mx-auto mt-3.5 max-w-xl font-sans text-[14px] leading-[1.58] text-coax-muted sm:text-[15px]">
            Front-desk scheduling, allergy-safe patient charts, SOAP notes,
            and multi-clinic controls—inside one calm, isolated workspace.
          </p>
          <div className="coax-layer-panel coax-delay-3 mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <Link
              href="/onboarding/owner"
              className="inline-flex h-11 items-center gap-1.5 rounded-full bg-coax-primary px-4 font-sans text-xs font-semibold text-white transition-colors hover:bg-coax-primary-hover sm:h-9.5"
            >
              <span>Start 7-day free trial</span>
              <span aria-hidden="true">→</span>
            </Link>
            <Link
              href="/workflow"
              className="coax-glass-control inline-flex h-11 items-center rounded-full border border-white/85 px-4 font-sans text-xs font-semibold text-[#0b1311] hover:border-coax-border-strong sm:h-9.5"
            >
              See how a visit flows
            </Link>
          </div>
        </div>
      </section>

      <main>
        <FeatureChipStrip />

        <section
          aria-labelledby="features-bento-heading"
          className="coax-cream-band mt-8 border-y border-coax-border/70"
        >
          <div className="mx-auto max-w-6xl px-4 py-11 sm:px-6 sm:py-14 lg:px-8">
            <ScrollReveal>
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.08em] text-coax-primary">
                    Core Capabilities
                  </p>
                  <h2
                    id="features-bento-heading"
                    className="font-sans mt-1 text-2xl font-medium tracking-[-0.025em] text-coax-text sm:text-[1.9rem]"
                  >
                    Built for calm mornings.
                  </h2>
                </div>
                <p className="max-w-sm text-xs leading-relaxed text-coax-muted sm:text-[13px]">
                  Interact with each module below to explore live queue counts,
                  safety alerts, booking links, and clinic isolation.
                </p>
              </div>
            </ScrollReveal>
            <CorePlatformBento />
          </div>
        </section>

        {/* Architecture & Safety Pillars */}
        <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
          <div className="grid gap-3.5 md:grid-cols-3">
            {SAFETY_PILLARS.map((item, idx) => (
              <ScrollReveal key={item.title} delayMs={idx * 90}>
                <div className="coax-glass-panel h-full rounded-2xl border p-5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-coax-primary">
                    {item.title}
                  </p>
                  <p className="font-display mt-1.5 text-xl font-bold tracking-[-0.02em] text-[#0b1311]">
                    {item.metric}
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed text-coax-muted">
                    {item.detail}
                  </p>
                </div>
              </ScrollReveal>
            ))}
          </div>
        </section>

        {/* RBAC Access Boundaries */}
        <section className="coax-cream-band border-t border-coax-border/70">
          <div className="mx-auto max-w-6xl px-4 py-11 sm:px-6 sm:py-14 lg:px-8">
            <RbacShowcase />
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
