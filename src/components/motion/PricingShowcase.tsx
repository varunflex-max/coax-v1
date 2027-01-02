"use client";

import * as React from "react";
import Link from "next/link";
import { ScrollReveal } from "@/components/ui/Motion";

type PlanId = "trial" | "monthly" | "six_month";

function getMonthlyPrice(clinics: number): number {
  if (clinics <= 1) return 59;
  if (clinics === 2) return 79;
  if (clinics === 3) return 99;
  return 110;
}

function getSixMonthPrice(clinics: number): number {
  if (clinics <= 1) return 329;
  return 399;
}

export function PricingShowcase() {
  const [clinicCount, setClinicCount] = React.useState<number>(1);
  const [selectedPlan, setSelectedPlan] = React.useState<PlanId>("monthly");

  const monthlyPrice = getMonthlyPrice(clinicCount);
  const sixMonthPrice = getSixMonthPrice(clinicCount);
  const sixMonthPerMo = Math.round(sixMonthPrice / 6);
  const sixMonthSavings = Math.max(0, monthlyPrice * 6 - sixMonthPrice);

  const plans: {
    id: PlanId;
    label: string;
    quote: string;
    durationLabel: string;
    maxClinicsLabel: string;
    price: number;
    suffix: string;
    breakdown: string;
    savingsNote?: string;
    ctaLabel: string;
    href: string;
    badge?: string;
    features: string[];
  }[] = [
    {
      id: "trial",
      label: "7-Day Free Trial",
      quote: "Try every feature with your team before paying a cent.",
      durationLabel: "7 days",
      maxClinicsLabel: "1 clinic only",
      price: 0,
      suffix: "",
      breakdown:
        clinicCount > 1
          ? "Limited to 1 clinic · No card required"
          : "No card required · Full access for 7 days",
      ctaLabel: "Start free trial",
      href: "/onboarding/owner?plan=trial&clinics=1",
      features: [
        "Branded clinic site & online booking",
        "Allergy-first patient charts",
        "Role-based staff invite codes",
        "Complete daily front-desk queue",
      ],
    },
    {
      id: "monthly",
      label: "1-Month Subscription",
      quote: "Flexible monthly access that scales from one chair to five clinics.",
      durationLabel: "Billed monthly",
      maxClinicsLabel: `${clinicCount} clinic${clinicCount > 1 ? "s" : ""} selected`,
      price: monthlyPrice,
      suffix: "/ mo",
      breakdown: "1 clinic $59 · 2 $79 · 3 $99 · 4–5 $110 / mo",
      ctaLabel: `Choose monthly (${clinicCount})`,
      href: `/onboarding/owner?plan=monthly&clinics=${clinicCount}`,
      badge: "Most popular",
      features: [
        "Everything included in the free trial",
        `Covers ${clinicCount} isolated clinic${clinicCount > 1 ? "s" : ""}`,
        "Structured SOAP notes with strict RBAC",
        "Automated appointment reminders",
      ],
    },
    {
      id: "six_month",
      label: "6-Month Subscription",
      quote: "Lock in our lowest rate for calm, uninterrupted clinic operations.",
      durationLabel: "Billed every 6 months",
      maxClinicsLabel: `${clinicCount} clinic${clinicCount > 1 ? "s" : ""} selected`,
      price: sixMonthPrice,
      suffix: "/ 6 mo",
      breakdown: "1 clinic $329 · 2–5 clinics $399 / 6 mo",
      savingsNote: `~$${sixMonthPerMo}/mo effective${sixMonthSavings > 0 ? ` · save $${sixMonthSavings}` : ""}`,
      ctaLabel: `Choose 6-month (${clinicCount})`,
      href: `/onboarding/owner?plan=six_month&clinics=${clinicCount}`,
      badge: "Best savings",
      features: [
        "6 months uninterrupted platform access",
        "Lowest rate for multi-clinic teams",
        "Upgrade clinic tier anytime",
        "Unlimited staff — zero per-seat fees",
      ],
    },
  ];

  return (
    <div>
      {/* Interactive Clinic Count Selector (1–5) */}
      <div className="mx-auto mt-6 flex w-fit flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-white/75 bg-white/60 p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.85),0_6px_18px_-10px_rgba(12,34,30,0.16)] sm:rounded-full">
        <span className="px-2.5 font-sans text-xs font-medium text-coax-muted">
          Clinics:
        </span>
        {[1, 2, 3, 4, 5].map((n) => {
          const active = clinicCount === n;
          return (
            <button
              key={n}
              type="button"
              onClick={() => setClinicCount(n)}
              aria-pressed={active}
              aria-label={`${n} clinic${n > 1 ? "s" : ""}`}
              className={`min-h-11 min-w-11 cursor-pointer rounded-full px-2.5 font-sans text-xs font-semibold tabular-nums transition-[color,background-color,box-shadow,transform] duration-200 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary sm:min-h-7.5 sm:min-w-8 ${
                active
                  ? "bg-coax-primary text-white shadow-sm"
                  : "text-coax-text hover:bg-white/80"
              }`}
            >
              {n}
            </button>
          );
        })}
      </div>

      {/* Minimal Unified Pricing Boxes */}
      <div className="mt-6 grid items-stretch gap-3 rounded-2xl border border-white/70 bg-white/45 p-2.5 backdrop-blur-md md:grid-cols-3">
        {plans.map((plan, idx) => {
          const isSelected = selectedPlan === plan.id;
          const isMonthly = plan.id === "monthly";
          return (
            <ScrollReveal key={plan.id} delayMs={idx * 70} className="h-full">
              <div
                role="button"
                tabIndex={0}
                aria-pressed={isSelected}
                onClick={() => setSelectedPlan(plan.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelectedPlan(plan.id);
                  }
                }}
                className={`flex h-full cursor-pointer flex-col rounded-xl border p-5 transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary ${
                  isMonthly
                    ? "border-[#123530]/40 bg-[#123530] text-white shadow-sm"
                    : isSelected
                      ? "border-[#4a6b62]/60 bg-white ring-1 ring-[#4a6b62]/20"
                      : "border-white/80 bg-white/85"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3
                    className={`font-sans text-sm font-semibold ${
                      isMonthly ? "text-white" : "text-coax-text"
                    }`}
                  >
                    {plan.label}
                  </h3>
                  {plan.badge && (
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        isMonthly
                          ? "bg-white text-coax-primary"
                          : "bg-[#e7efe9] text-[#2d4d44]"
                      }`}
                    >
                      {plan.badge}
                    </span>
                  )}
                </div>

                <p
                  key={`${plan.id}-${plan.price}`}
                  className={`coax-price-swap mt-4 font-sans text-3xl font-semibold tracking-[-0.03em] tabular-nums ${
                    isMonthly ? "text-white" : "text-coax-text"
                  }`}
                >
                  ${plan.price}
                  {plan.suffix && (
                    <span
                      className={`ml-1 text-xs font-normal ${
                        isMonthly ? "text-coax-on-primary-muted" : "text-coax-subtle"
                      }`}
                    >
                      {plan.suffix}
                    </span>
                  )}
                </p>

                <p
                  className={`mt-1 text-xs ${
                    isMonthly ? "text-coax-on-primary-muted" : "text-coax-muted"
                  }`}
                >
                  {plan.durationLabel} · {plan.maxClinicsLabel}
                </p>

                <ul
                  className={`mt-4 space-y-1.5 text-xs ${
                    isMonthly ? "text-coax-on-primary-muted" : "text-coax-muted"
                  }`}
                >
                  {plan.features.slice(0, 3).map((feat) => (
                    <li key={feat} className="flex items-center gap-2">
                      <span aria-hidden="true">✓</span>
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-auto pt-5">
                  <Link
                    href={plan.href}
                    onClick={(e) => e.stopPropagation()}
                    className={`coax-arrow-nudge inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-full border font-sans text-xs font-semibold transition-colors duration-200 sm:h-9.5 ${
                      isMonthly
                        ? "border-white/90 bg-white text-[#0b1311] hover:bg-[#f3ede0]"
                        : "border-[#3c5951] bg-[#4a6b62] text-[#f8f7f3] hover:bg-[#3f5d55]"
                    }`}
                  >
                    <span>{plan.ctaLabel}</span>
                    <span aria-hidden="true">→</span>
                  </Link>
                </div>
              </div>
            </ScrollReveal>
          );
        })}
      </div>
    </div>
  );
}
