import Link from "next/link";
import { AppHeader } from "@/components/shell/AppHeader";
import { Card } from "@/components/ui/Primitives";
import { SUBSCRIPTION_PLANS } from "@/modules/contracts";

export default function HomePage() {
  return (
    <div className="min-h-screen bg-slate-50">
      <AppHeader />
      <main className="animate-coax-fade-up mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14">
        <span className="inline-block rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800">
          COAX V1 · Dental Clinic Management SaaS
        </span>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
          Coordinate, Automate, Understand, Control.
        </h1>
        <p className="mt-3 max-w-2xl text-base text-slate-600">
          One centralized multi-tenant platform giving every dental clinic its
          own customizable public website and private operations portal.
        </p>

        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            href="/onboarding/owner"
            className="inline-flex h-11 items-center rounded-md bg-teal-700 px-5 text-sm font-medium text-white hover:bg-teal-800"
          >
            Owner / Manager Portal
          </Link>
          <Link
            href="/onboarding/staff"
            className="inline-flex h-11 items-center rounded-md border border-slate-300 bg-white px-5 text-sm font-medium text-slate-800 hover:bg-slate-100"
          >
            Join Clinic as Staff
          </Link>
          <Link
            href="/site/brightsmile"
            className="inline-flex h-11 items-center rounded-md border border-teal-200 bg-teal-50 px-5 text-sm font-medium text-teal-800 hover:bg-teal-100"
          >
            Preview Demo Clinic Site
          </Link>
        </div>

        <section className="mt-14 grid gap-4 md:grid-cols-3">
          {SUBSCRIPTION_PLANS.map((plan) => (
            <Card
              key={plan.id}
              title={plan.label}
              description={plan.durationLabel}
            >
              <p className="text-sm font-medium text-slate-900">
                {plan.priceSummary}
              </p>
              <p className="mt-2 text-xs text-slate-500">
                Up to {plan.maxClinics} clinic{plan.maxClinics > 1 ? "s" : ""}
              </p>
            </Card>
          ))}
        </section>

        <div className="mt-10 border-t border-slate-200 pt-6 text-xs text-slate-500">
          Platform Administration:{" "}
          <Link
            href="/platform-admin"
            className="font-medium text-teal-700 hover:underline"
          >
            Open /platform-admin
          </Link>
        </div>
      </main>
    </div>
  );
}
