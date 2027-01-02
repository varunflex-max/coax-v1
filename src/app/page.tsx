import Link from "next/link";
import { AppHeader } from "@/components/shell/AppHeader";
import { SiteFooter } from "@/components/shell/SiteFooter";
import { CorePlatformBento } from "@/components/motion/CorePlatformBento";
import { FeatureChipStrip } from "@/components/motion/FeatureChipStrip";
import { EditorialLine, HeroStage } from "@/components/motion/HeroStage";
import { InteractivePreviewStage } from "@/components/motion/InteractivePreviewStage";
import { PricingShowcase } from "@/components/motion/PricingShowcase";
import { RbacShowcase } from "@/components/motion/RbacShowcase";
import { ScrollFoldPanel } from "@/components/motion/ScrollFoldPanel";
import { SpatialCard } from "@/components/motion/SpatialCard";
import { WorkflowTimeline } from "@/components/motion/WorkflowTimeline";
import {
  AmbientTealWash,
  ScrollReveal,
} from "@/components/ui/Motion";

export default function HomePage() {
  return (
    <div className="min-h-screen text-coax-text overflow-x-hidden">
      <AppHeader />

      <HeroStage>
        <div className="coax-hero-expand-surface coax-hero-backdrop relative overflow-hidden">
          <div aria-hidden="true" className="coax-hero-media" />
          <div aria-hidden="true" className="coax-hero-veil" />
          <div className="relative z-10">
            <main>
              {/* Split Editorial Hero: Interactive Product Stage Left, Reference Copy Right */}
              <section className="mx-auto grid max-w-[1400px] items-stretch gap-8 px-4 pt-20 pb-12 sm:px-6 sm:pt-24 sm:pb-16 lg:grid-cols-[minmax(0,1.04fr)_minmax(0,0.96fr)] lg:gap-10 lg:px-8 xl:gap-14">
                <div className="coax-hero-parallax-copy mx-auto flex w-full flex-col items-center justify-center rounded-none py-2 text-center sm:py-4 lg:order-2 lg:mx-0 lg:items-end lg:justify-between lg:pt-20 lg:pb-1 lg:text-right xl:pt-24">
                  <div className="max-w-[29rem] lg:ml-auto lg:rounded-2xl lg:bg-gradient-to-l lg:from-[#f6f1e8]/76 lg:via-[#f6f1e8]/50 lg:to-transparent lg:px-5 lg:py-4">
                    <h1 className="font-display text-balance w-full text-[2rem] font-bold leading-[1.04] tracking-[-0.03em] text-[#0b1311] sm:text-[2.5rem] lg:text-[2.35rem] xl:text-[2.7rem]">
                      <EditorialLine delayMs={150}>
                        <span>Your clinic.</span>
                      </EditorialLine>
                      <EditorialLine delayMs={220}>
                        <span>One calm workspace.</span>
                      </EditorialLine>
                    </h1>

                    <p className="coax-layer-panel coax-delay-3 mt-4 font-sans text-[15.5px] font-medium leading-[1.45] tracking-[-0.005em] text-[#14201c] sm:text-[17px]">
                      Everything your dental practice needs, in one place.
                    </p>

                    <p className="coax-layer-panel coax-delay-4 mt-2.5 font-sans text-[13.5px] font-normal leading-[1.6] tracking-[0.01em] text-[#24322e] sm:text-[14.5px]">
                      Appointments, clinical records, SOAP notes and your clinic
                      website — simplified.
                    </p>
                  </div>

                  <div className="w-fit lg:mt-auto lg:ml-auto lg:pt-8">
                    <div className="coax-layer-panel coax-delay-4 mt-6 flex flex-wrap items-center justify-center gap-3 sm:mt-7 lg:mt-0 lg:justify-end">
                      <Link
                        href="/onboarding/owner"
                        className="coax-arrow-nudge coax-glass-btn coax-glass-btn-primary inline-flex h-11 items-center gap-2.5 rounded-full border border-white/25 bg-[#123530]/90 px-5 font-sans text-[13.5px] font-semibold tracking-[-0.01em] text-white backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.3),0_12px_28px_-10px_rgba(12,34,30,0.45)] hover:bg-[#123530] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary focus-visible:ring-offset-2"
                      >
                        <span>Start 7-day free trial</span>
                        <svg
                          aria-hidden="true"
                          width="13"
                          height="13"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.3"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M7 17L17 7M8 7h9v9" />
                        </svg>
                      </Link>
                      <Link
                        href="/demo"
                        className="coax-glass-btn inline-flex h-11 items-center justify-center rounded-full border border-white/75 bg-white/58 px-5 font-sans text-[13.5px] font-semibold tracking-[-0.01em] text-[#0b1311] backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_10px_24px_-12px_rgba(12,34,30,0.2)] hover:bg-white/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary focus-visible:ring-offset-2"
                      >
                        View live clinic site
                      </Link>
                    </div>

                    <div className="coax-layer-panel coax-delay-5 mt-3.5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 font-sans text-xs font-medium text-[#1b2924] lg:justify-end">
                      <span className="inline-flex items-center gap-1.5">
                        <svg
                          aria-hidden="true"
                          className="h-3.5 w-3.5 text-coax-success"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.6"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M5 12l5 5L20 7" />
                        </svg>
                        No card required
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <svg
                          aria-hidden="true"
                          className="h-3.5 w-3.5 text-coax-success"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.6"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M5 12l5 5L20 7" />
                        </svg>
                        WCAG 2.2 AA
                      </span>
                      <Link
                        href="/onboarding/staff"
                        className="inline-flex min-h-11 items-center font-semibold text-coax-primary underline decoration-coax-primary/40 underline-offset-4 transition-colors duration-[600ms] hover:decoration-coax-primary sm:min-h-0"
                      >
                        Have a staff join code?
                      </Link>
                    </div>
                  </div>
                </div>

                {/* Expanded Interactive Bento Product Stage */}
                <div className="min-w-0 lg:order-1">
                  <InteractivePreviewStage />
                </div>
              </section>
            </main>
          </div>
        </div>
      </HeroStage>

      {/* Interactive Feature Chips placed directly above Built for clinics */}
      <FeatureChipStrip />

      {/* Editorial Statement — Compact Reversible 3D Scroll-Folding sage-cream panel */}
      <section className="mx-auto max-w-6xl px-4 py-9 sm:px-6 sm:py-12 lg:px-8">
        <ScrollFoldPanel maxDeg={5} depthPx={16}>
          <div className="grid gap-4 rounded-2xl border border-[#d5cbb9]/80 bg-gradient-to-br from-[#f6efe3]/92 via-[#ede4d4]/86 to-[#dee5df]/90 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.8),0_12px_30px_-18px_rgba(18,53,48,0.18)] backdrop-blur-sm sm:gap-6 sm:p-7 md:grid-cols-[12rem_minmax(0,1fr)] md:items-start lg:p-8">
            <h2 className="font-sans text-lg font-bold leading-snug tracking-[-0.02em] text-[#0e2e29] sm:text-xl">
              Built for clinics
            </h2>
            <div className="max-w-3xl space-y-1.5">
              <p className="font-sans text-[1.25rem] font-medium leading-[1.24] tracking-[-0.02em] text-[#0b1311] sm:text-[1.55rem] lg:text-[1.75rem]">
                No sticky notes. No double-booked chairs.
              </p>
              <p className="font-sans text-[1.25rem] font-normal leading-[1.24] tracking-[-0.02em] text-[#143a34] sm:text-[1.55rem] lg:text-[1.75rem]">
                One steady screen for bookings, safety alerts, and clinical
                notes.
              </p>
            </div>
          </div>
        </ScrollFoldPanel>
      </section>

      {/* Core Platform — Compact Creamy Band + Glassmorphic Bento Grid */}
      <section
        aria-labelledby="capabilities-heading"
        className="coax-cream-band border-y border-coax-border/70"
      >
        <div className="mx-auto max-w-6xl px-4 py-11 sm:px-6 sm:py-14 lg:px-8">
          <ScrollReveal>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="max-w-2xl">
                <p className="font-sans text-xs font-bold uppercase tracking-[0.08em] text-[#0c2c27]">
                  Core platform
                </p>
                <h2
                  id="capabilities-heading"
                  className="font-sans mt-1 text-2xl font-medium leading-[1.15] tracking-[-0.025em] text-coax-text sm:text-[2rem]"
                >
                  Built for calm mornings.
                </h2>
              </div>
              <p className="max-w-sm text-xs leading-relaxed text-coax-muted sm:text-[13px]">
                Everything your team uses from check-in to signed note.
              </p>
            </div>
          </ScrollReveal>

          <CorePlatformBento />
        </div>
      </section>

      {/* Compact Atmospheric Workflow Timeline */}
      <section className="coax-atmosphere-panel border-b border-coax-border">
        <div className="mx-auto max-w-6xl px-4 py-11 sm:px-6 sm:py-14 lg:px-8">
          <ScrollReveal>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs font-medium tracking-wide text-coax-subtle">
                  How a visit flows
                </p>
                <h2
                  id="workflow-heading"
                  className="font-sans mt-1 text-2xl font-medium tracking-[-0.025em] text-coax-text sm:text-[1.85rem]"
                >
                  Booking to signed note.
                </h2>
              </div>
              <Link
                href="/demo"
                className="coax-arrow-nudge coax-apple-badge coax-glass-btn inline-flex min-h-11 items-center gap-1.5 rounded-full border border-white/75 bg-white/45 px-3.5 py-1.5 font-display text-xs font-semibold text-coax-primary hover:bg-white/70 sm:min-h-8"
              >
                <span>Try the booking flow</span>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M7 17L17 7M8 7h9v9" />
                </svg>
              </Link>
            </div>
          </ScrollReveal>

          <WorkflowTimeline />
        </div>
      </section>

      {/* Role-Based Access — Compact Split Bento */}
      <section className="coax-cream-band border-b border-coax-border/70">
        <div className="mx-auto max-w-6xl px-4 py-11 sm:px-6 sm:py-14 lg:px-8">
          <RbacShowcase />
        </div>
      </section>

      {/* Pricing — Compact High-Contrast Subscription Cards + Terms */}
      <section
        id="pricing"
        aria-labelledby="pricing-heading"
        className="coax-pricing-backdrop relative overflow-hidden border-b border-coax-border"
      >
        <AmbientTealWash variant="section" />
        <div className="relative z-10 mx-auto max-w-6xl px-4 py-11 sm:px-6 sm:py-14 lg:px-8">
          <ScrollReveal>
            <div className="mx-auto max-w-xl text-center">
              <p className="text-xs font-medium tracking-wide text-coax-subtle">
                Pricing
              </p>
              <h2
                id="pricing-heading"
                className="font-sans mt-1 text-2xl font-medium tracking-[-0.025em] text-coax-text sm:text-[2.15rem]"
              >
                Simple plans in USD.
              </h2>
              <p className="mt-1.5 text-xs text-coax-muted sm:text-[13px]">
                Flat clinic pricing. No per-seat fees.
              </p>
            </div>
          </ScrollReveal>

          <PricingShowcase />

          {/* Terms & Conditions + Renewal Policies */}
          <div className="coax-glass-panel mx-auto mt-6 max-w-4xl rounded-2xl border p-4 text-[11px] leading-relaxed text-[#24302d] sm:p-4.5">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <p className="font-display font-bold text-[#0b1311]">
                  Renewal Policy
                </p>
                <p className="mt-0.5">
                  All plans are renewed manually. COAX does not store your card
                  or charge you automatically; your billing dashboard shows the
                  expiry date and lets you renew in one checkout.
                </p>
              </div>
              <div>
                <p className="font-display font-bold text-[#0b1311]">
                  Terms &amp; Payment Security
                </p>
                <p className="mt-0.5">
                  Payments are processed securely by Razorpay; COAX never stores
                  card numbers. Read our{" "}
                  <Link href="/legal/terms" className="font-semibold text-coax-primary underline underline-offset-2">
                    Terms of Service
                  </Link>
                  ,{" "}
                  <Link href="/legal/privacy" className="font-semibold text-coax-primary underline underline-offset-2">
                    Privacy Policy
                  </Link>
                  , and{" "}
                  <Link href="/legal/cookie" className="font-semibold text-coax-primary underline underline-offset-2">
                    Cookie Policy
                  </Link>
                  .
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Bottom CTA — Compact Floating Glass Stage with reversible scroll fold */}
      <section className="coax-cream-band px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
        <div className="mx-auto max-w-6xl">
          <ScrollFoldPanel maxDeg={5} hinge="top" depthPx={16}>
            <SpatialCard
              className="coax-obsidian-panel coax-pop-depth relative overflow-hidden rounded-3xl border border-white/20 px-5 py-10 text-center sm:px-10 sm:py-12"
            >
              <AmbientTealWash variant="section" />
              <div className="relative z-10">
                <p className="text-xs font-medium tracking-wide text-[#c8dcd4]">
                  Get started
                </p>
                <h2 className="font-sans mt-2 text-2xl font-medium tracking-[-0.025em] text-white sm:text-[2.15rem]">
                  Ready to calm your clinic?
                </h2>
                <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-coax-on-primary-muted sm:text-sm">
                  Launch your clinic site, invite staff, and take bookings today.
                </p>
                <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                  <Link
                    href="/onboarding/owner"
                    className="coax-arrow-nudge coax-glass-btn coax-glass-btn-primary inline-flex h-11 items-center gap-2 rounded-full bg-white px-5 font-display text-[13px] font-bold text-[#0b1311] shadow-[inset_0_1px_0_rgba(255,255,255,0.98),0_14px_28px_-10px_rgba(0,0,0,0.4)] hover:bg-[#f3ede0] sm:h-10"
                  >
                    <span>Create your clinic account</span>
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M5 12h14M13 5l7 7-7 7" />
                    </svg>
                  </Link>
                  <Link
                    href="/demo"
                    className="coax-apple-badge coax-glass-btn coax-smooth-pop inline-flex h-11 items-center rounded-full border border-white/35 bg-white/10 px-5 font-display text-[13px] font-semibold text-white hover:bg-white/20 sm:h-10"
                  >
                    Explore example site
                  </Link>
                </div>
              </div>
            </SpatialCard>
          </ScrollFoldPanel>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}
