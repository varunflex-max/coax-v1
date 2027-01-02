import type { Metadata } from "next";
import Link from "next/link";
import { AppHeader } from "@/components/shell/AppHeader";
import { SiteFooter } from "@/components/shell/SiteFooter";
import { EditorialLine } from "@/components/motion/HeroStage";
import { PricingShowcase } from "@/components/motion/PricingShowcase";
import { ScrollReveal } from "@/components/ui/Motion";

export const metadata: Metadata = {
  title: "Pricing — COAX V1 Dental Clinic Platform",
  description:
    "Simple, flat USD clinic pricing for COAX V1. Start with a 7-day free trial or run up to 5 isolated dental clinics with zero per-seat fees.",
};

const TIER_ROWS = [
  { clinics: "1 clinic", monthly: "$59 / mo", sixMonth: "$329 / 6 mo", savings: "Save $25" },
  { clinics: "2 clinics", monthly: "$79 / mo", sixMonth: "$399 / 6 mo", savings: "Save $75" },
  { clinics: "3 clinics", monthly: "$99 / mo", sixMonth: "$399 / 6 mo", savings: "Save $195" },
  { clinics: "4–5 clinics", monthly: "$110 / mo", sixMonth: "$399 / 6 mo", savings: "Save $261" },
] as const;

const FAQS = [
  {
    q: "Are there any per-staff or per-dentist fees?",
    a: "No. Every plan includes unlimited role-based staff accounts (owners, managers, dentists, and receptionists) inside your clinic count.",
  },
  {
    q: "Do I need a card for the 7-day free trial?",
    a: "No card is required. The trial gives you full access for 1 clinic so you can test booking, queues, and charts first.",
  },
  {
    q: "How do renewals work?",
    a: "All V1 plans are renewed manually — COAX does not charge you automatically. We show your expiry date in the billing dashboard and remind you before it ends so you can renew for another cycle.",
  },
  {
    q: "Is payment information stored by COAX?",
    a: "Never. All payments are processed securely by Razorpay and COAX stores only subscription status metadata.",
  },
] as const;

export default function PricingPage() {
  return (
    <div className="min-h-screen text-coax-text">
      <AppHeader />

      {/* Minimal Hero Reveal (ICOMAT) */}
      <section className="coax-page-backdrop border-b border-coax-border/70">
        <div className="coax-minimal-hero-in mx-auto max-w-6xl px-4 pt-24 pb-10 text-center sm:px-6 sm:pt-28 sm:pb-12 lg:px-8">
          <p className="font-sans text-[11px] font-semibold uppercase tracking-[0.14em] text-coax-primary">
            Transparent USD Pricing
          </p>
          <h1 className="font-display text-balance mx-auto mt-2 max-w-3xl text-[2rem] font-bold leading-[1.08] tracking-[-0.03em] text-[#0b1311] sm:text-[2.95rem]">
            <EditorialLine delayMs={100}>
              <span>Simple flat plans.</span>
            </EditorialLine>
            <EditorialLine delayMs={240}>
              <span className="text-coax-primary">Zero per-seat fees.</span>
            </EditorialLine>
          </h1>
          <p className="coax-layer-panel coax-delay-2 mx-auto mt-3.5 max-w-xl font-sans text-[14px] leading-[1.58] text-coax-muted sm:text-[15px]">
            Start free for 7 days on one practice, then scale smoothly up to
            five isolated dental clinics under a single owner login.
          </p>
        </div>
      </section>

      <main>
        <section className="coax-pricing-backdrop border-b border-coax-border">
          <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
            <PricingShowcase />

            {/* Terms & Renewal Policy */}
            <div className="coax-glass-panel mx-auto mt-6 max-w-4xl rounded-2xl border p-4 text-[11px] leading-relaxed text-[#24302d] sm:p-4.5">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <p className="font-display font-bold text-[#0b1311]">
                    Renewal Policy
                  </p>
                  <p className="mt-0.5">
                    All plans are renewed manually. COAX does not store your
                    card or charge you automatically; your billing dashboard
                    shows the expiry date and lets you renew in one checkout.
                  </p>
                </div>
                <div>
                  <p className="font-display font-bold text-[#0b1311]">
                    Terms &amp; Payment Security
                  </p>
                  <p className="mt-0.5">
                    Processed securely by Razorpay. Read our{" "}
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

        {/* Tier Comparison Table */}
        <section className="mx-auto max-w-4xl px-4 py-11 sm:px-6 sm:py-14">
          <ScrollReveal>
            <h2 className="font-sans text-center text-2xl font-medium tracking-[-0.025em] text-coax-text">
              Rate schedule (USD)
            </h2>
          </ScrollReveal>
          <div className="coax-glass-panel mt-5 overflow-x-auto rounded-2xl border">
            <table className="w-full min-w-[460px] text-left text-xs">
              <thead className="border-b border-coax-border/70 bg-white/55 text-[11px] font-semibold uppercase tracking-wider text-coax-subtle">
                <tr>
                  <th className="px-4 py-3">Clinics Covered</th>
                  <th className="px-4 py-3">Monthly Plan</th>
                  <th className="px-4 py-3">6-Month Plan</th>
                  <th className="px-4 py-3">6-Month Savings</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-coax-border/50 text-coax-text tabular-nums">
                {TIER_ROWS.map((row) => (
                  <tr key={row.clinics} className="hover:bg-white/40">
                    <td className="px-4 py-3 font-semibold">{row.clinics}</td>
                    <td className="px-4 py-3">{row.monthly}</td>
                    <td className="px-4 py-3 font-semibold text-coax-primary">
                      {row.sixMonth}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-full border border-coax-success-border bg-coax-success-bg px-2 py-0.5 text-[11px] font-semibold text-coax-success">
                        {row.savings}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Compact FAQ Grid */}
        <section className="coax-cream-band border-t border-coax-border/70">
          <div className="mx-auto max-w-5xl px-4 py-11 sm:px-6 sm:py-14">
            <h2 className="font-sans text-center text-2xl font-medium tracking-[-0.025em] text-coax-text">
              Common questions
            </h2>
            <div className="mt-6 grid gap-3.5 sm:grid-cols-2">
              {FAQS.map((item) => (
                <div
                  key={item.q}
                  className="coax-glass-panel rounded-2xl border p-4 sm:p-5"
                >
                  <p className="font-sans text-[13px] font-semibold text-coax-text">
                    {item.q}
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed text-coax-muted">
                    {item.a}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
