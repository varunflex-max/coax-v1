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
  >(
    subscription?.plan_type === "six_month" ? "six_month" : "monthly",
  );
  const [clinicLimit, setClinicLimit] = React.useState<number>(
    subscription?.clinic_limit ?? 1,
  );

  const selectedPriceUsd = getPlanPriceUsd(paidPlanType, clinicLimit);
  const isPaidActive =
    subscription &&
    (subscription.plan_type === "monthly" ||
      subscription.plan_type === "six_month");
  const canUpgradeSize =
    Boolean(isPaidActive) &&
    Boolean(onUpgradeClinicSize) &&
    subscription !== null &&
    clinicLimit > subscription.clinic_limit;

  return (
    <div className="space-y-4">
      {subscription && (
        <div className="space-y-1.5 rounded-lg border border-teal-200 bg-teal-50 p-3.5 text-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold uppercase text-slate-900">
              Active: {subscription.plan_type.replace("_", "-")} Plan
            </span>
            <StatusBadge label={subscription.status} tone="success" />
          </div>
          <p className="text-xs text-slate-700">
            Clinic limit: {subscription.clinic_limit} clinic
            {subscription.clinic_limit > 1 ? "s" : ""}
            {subscription.trial_ends_at
              ? ` · Trial ends ${new Date(subscription.trial_ends_at).toLocaleDateString()}`
              : ""}
          </p>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {/* Option 1: 7-Day Free Trial */}
        <div className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Option 1: 7-Day Free Trial
              </h3>
              <StatusBadge label="$0 · No Card" tone="info" />
            </div>
            <p className="text-xs text-slate-600">
              Try COAX free for 7 days with 1 clinic. Upgrade to a paid
              subscription anytime before or after the trial ends.
            </p>
          </div>

          <div className="mt-4">
            {subscription?.plan_type === "trial" ? (
              <p className="text-xs font-medium text-teal-700">
                7-day free trial is currently active.
              </p>
            ) : isPaidActive ? (
              <p className="text-xs text-slate-500">
                You are already on a paid subscription.
              </p>
            ) : (
              <Button
                size="sm"
                variant="outline"
                disabled={!canAct || busy}
                onClick={() => void onStartTrial()}
                className="w-full"
              >
                {busy ? "Activating…" : "Activate 7-Day Free Trial"}
              </Button>
            )}
          </div>
        </div>

        {/* Option 2: Paid Subscription & Clinic Size Program */}
        <div className="flex flex-col justify-between rounded-lg border border-teal-200 bg-teal-50/30 p-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Option 2: Paid Subscription
              </h3>
              <StatusBadge label={`$${selectedPriceUsd} USD`} tone="success" />
            </div>

            <div>
              <p className="mb-1 text-xs font-medium text-slate-700">
                Billing Cycle
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  aria-pressed={paidPlanType === "monthly"}
                  onClick={() => setPaidPlanType("monthly")}
                  className={`rounded-md border px-2.5 py-1.5 text-xs font-medium ${
                    paidPlanType === "monthly"
                      ? "border-teal-700 bg-teal-700 text-white"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  1-Month Plan
                </button>
                <button
                  type="button"
                  aria-pressed={paidPlanType === "six_month"}
                  onClick={() => setPaidPlanType("six_month")}
                  className={`rounded-md border px-2.5 py-1.5 text-xs font-medium ${
                    paidPlanType === "six_month"
                      ? "border-teal-700 bg-teal-700 text-white"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  6-Month Plan
                </button>
              </div>
            </div>

            <div>
              <p className="mb-1 text-xs font-medium text-slate-700">
                Clinic Size Program (1–{MAX_CLINICS_PER_ACCOUNT} Clinics)
              </p>
              <div className="grid grid-cols-5 gap-1.5">
                {[1, 2, 3, 4, 5].map((count) => (
                  <button
                    key={count}
                    type="button"
                    aria-pressed={clinicLimit === count}
                    onClick={() => setClinicLimit(count)}
                    className={`rounded-md border py-1.5 text-xs font-medium ${
                      clinicLimit === count
                        ? "border-teal-700 bg-teal-700 text-white"
                        : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {count}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-[11px] text-slate-600">
                Selected: {clinicLimit} clinic{clinicLimit > 1 ? "s" : ""} · $
                {selectedPriceUsd} USD (
                {paidPlanType === "monthly" ? "per month" : "for 6 months"})
              </p>
            </div>
          </div>

          <div className="mt-4 space-y-2">
            <Button
              size="sm"
              disabled={!canAct || busy}
              onClick={() => void onStartPaidCheckout(paidPlanType, clinicLimit)}
              className="w-full"
            >
              {busy
                ? "Creating Order…"
                : `Buy ${paidPlanType === "monthly" ? "1-Month" : "6-Month"} Plan ($${selectedPriceUsd} USD)`}
            </Button>
            {canUpgradeSize && onUpgradeClinicSize && (
              <Button
                size="sm"
                variant="outline"
                disabled={!canAct || busy}
                onClick={() => void onUpgradeClinicSize(clinicLimit)}
                className="w-full"
              >
                Upgrade Existing Plan to {clinicLimit} Clinics
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
