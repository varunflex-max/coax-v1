"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { StatusBadge } from "@/components/ui/Primitives";
import { getPlanPriceUsd, MAX_CLINICS_PER_ACCOUNT } from "@/modules/contracts";

export interface ActiveSubscriptionSummary {
  plan_type: string;
  clinic_limit: number;
  status: string;
  trial_ends_at?: string | null;
}

const CLINIC_COUNTS = [1, 2, 3, 4, 5];

export function SubscriptionOptions({
  subscription,
  canAct,
  busy,
  onStartTrial,
  onStartPaidCheckout,
  onUpgradeClinicSize,
}: {
  subscription: ActiveSubscriptionSummary | null;
  canAct: boolean;
  busy: boolean;
  onStartTrial: () => Promise<void> | void;
  onStartPaidCheckout: (
    planType: "monthly" | "six_month",
    clinicLimit: number,
  ) => Promise<void> | void;
  onUpgradeClinicSize?: (requestedClinicLimit: number) => Promise<void> | void;
}) {
  const [paidPlanType, setPaidPlanType] = React.useState<
    "monthly" | "six_month"
  >(subscription?.plan_type === "six_month" ? "six_month" : "monthly");
  const [clinicLimit, setClinicLimit] = React.useState<number>(
    subscription?.clinic_limit ?? 1,
  );

  const selectedPriceUsd = getPlanPriceUsd(paidPlanType, clinicLimit);
  const isPaidActive =
    subscription?.plan_type === "monthly" ||
    subscription?.plan_type === "six_month";
  const canUpgradeSize =
    Boolean(isPaidActive) &&
    Boolean(onUpgradeClinicSize) &&
    subscription !== null &&
    clinicLimit > subscription.clinic_limit;

  return (
    <div className="space-y-4">
      {subscription && (
        <div className="rounded-md border border-coax-border bg-coax-primary-tint px-3.5 py-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-coax-text">
              {subscription.plan_type === "trial"
                ? "7-day trial"
                : `${subscription.plan_type === "six_month" ? "6-month" : "1-month"} plan`}
              <span className="ml-2 font-normal text-coax-muted">
                {subscription.clinic_limit} clinic
                {subscription.clinic_limit > 1 ? "s" : ""}
              </span>
            </span>
            <StatusBadge
              label={subscription.status}
              tone={
                subscription.status === "active" ||
                subscription.status === "trialing"
                  ? "success"
                  : "warning"
              }
            />
          </div>
          {subscription.trial_ends_at && (
            <p className="mt-1 text-xs text-coax-muted">
              Trial ends{" "}
              {new Date(subscription.trial_ends_at).toLocaleDateString()}
            </p>
          )}
        </div>
      )}

      {/* Stacked on purpose: this component is rendered inside a narrow
          column, so a nested 2-up grid squeezes labels into mid-word breaks. */}
      <div className="grid gap-3">
        <section className="rounded-md border border-coax-border p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-sm font-semibold text-coax-text">
              7-day free trial
            </h3>
            <p className="whitespace-nowrap text-sm font-semibold text-coax-text">
              $0
              <span className="ml-1 text-xs font-normal text-coax-subtle">
                no card
              </span>
            </p>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-coax-muted">
            One clinic, full access for 7 days. Upgrade to a paid plan whenever
            you are ready — your data stays put.
          </p>
          <div className="mt-3">
            {subscription?.plan_type === "trial" ? (
              <p className="text-xs font-medium text-coax-primary">
                Your trial is active.
              </p>
            ) : isPaidActive ? (
              <p className="text-xs text-coax-subtle">
                You are already on a paid subscription.
              </p>
            ) : (
              <Button
                size="sm"
                variant="outline"
                disabled={!canAct || busy}
                onClick={() => void onStartTrial()}
              >
                {busy ? "Activating…" : "Start free trial"}
              </Button>
            )}
          </div>
        </section>

        <section className="rounded-md border border-coax-border bg-coax-bg/40 p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-sm font-semibold text-coax-text">Paid plan</h3>
            <p className="whitespace-nowrap text-sm font-semibold text-coax-text">
              ${selectedPriceUsd}
              <span className="ml-1 text-xs font-normal text-coax-subtle">
                USD {paidPlanType === "monthly" ? "/ month" : "/ 6 months"}
              </span>
            </p>
          </div>

          <fieldset className="mt-3">
            <legend className="mb-1.5 text-xs font-medium text-coax-muted">
              Billing cycle
            </legend>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ["monthly", "1 month"],
                  ["six_month", "6 months"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={paidPlanType === value}
                  onClick={() => setPaidPlanType(value)}
                  className={`h-11 whitespace-nowrap rounded-md border px-2 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary sm:h-9 ${
                    paidPlanType === value
                      ? "border-coax-primary bg-coax-primary text-white"
                      : "border-coax-border-input bg-coax-surface text-coax-muted hover:bg-coax-bg"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="mt-3">
            <legend className="mb-1.5 text-xs font-medium text-coax-muted">
              How many clinics?
            </legend>
            <div className="grid grid-cols-5 gap-1.5">
              {CLINIC_COUNTS.map((count) => (
                <button
                  key={count}
                  type="button"
                  aria-pressed={clinicLimit === count}
                  aria-label={`${count} clinic${count > 1 ? "s" : ""}`}
                  onClick={() => setClinicLimit(count)}
                  className={`h-11 rounded-md border text-xs font-medium tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary sm:h-9 ${
                    clinicLimit === count
                      ? "border-coax-primary bg-coax-primary text-white"
                      : "border-coax-border-input bg-coax-surface text-coax-muted hover:bg-coax-bg"
                  }`}
                >
                  {count}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-coax-muted">
              {paidPlanType === "monthly"
                ? `$${selectedPriceUsd} USD per month for ${clinicLimit} clinic${clinicLimit > 1 ? "s" : ""}.`
                : `$${selectedPriceUsd} USD for 6 months, covering ${clinicLimit} clinic${clinicLimit > 1 ? "s" : ""}.`}
            </p>
          </fieldset>

          <div className="mt-3 space-y-2">
            <Button
              size="sm"
              disabled={!canAct || busy}
              onClick={() => void onStartPaidCheckout(paidPlanType, clinicLimit)}
              className="w-full whitespace-nowrap"
            >
              {busy
                ? "Opening checkout…"
                : isPaidActive
                  ? "Pay for this plan"
                  : `Continue to payment · $${selectedPriceUsd} USD`}
            </Button>
            {canUpgradeSize && onUpgradeClinicSize && (
              <Button
                size="sm"
                variant="outline"
                disabled={!canAct || busy}
                onClick={() => void onUpgradeClinicSize(clinicLimit)}
                className="w-full whitespace-nowrap"
              >
                Upgrade tier to {clinicLimit} clinics
              </Button>
            )}
          </div>

          <p className="mt-2.5 text-[11px] text-coax-subtle">
            Up to {MAX_CLINICS_PER_ACCOUNT} clinics per account. Card details are
            collected by Razorpay, never by COAX.
          </p>
        </section>
      </div>
    </div>
  );
}
