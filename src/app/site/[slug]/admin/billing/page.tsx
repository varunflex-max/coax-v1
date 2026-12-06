"use client";

import * as React from "react";
import { useClinicAdminContext } from "@/components/layouts/AdminShell";
import { Alert, Card, StatusBadge } from "@/components/ui/Primitives";
import { hasClinicPermission } from "@/lib/auth/roles";
import { SUBSCRIPTION_PLANS } from "@/modules/contracts";

interface LiveSubState {
  plan_type: string;
  clinic_limit: number;
  status: string;
  trial_ends_at: string | null;
}

export default function AdminBillingPage() {
  const { activeRoles } = useClinicAdminContext();
  const canManageBilling = hasClinicPermission(
    activeRoles,
    "subscription:manage",
  );
  const [sub, setSub] = React.useState<LiveSubState | null>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    if (!canManageBilling) {
      setLoading(false);
      return;
    }
    fetch("/api/onboarding/owner", { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => {
        if (json?.ok && json.data?.subscription) {
          setSub(json.data.subscription);
        }
      })
      .finally(() => setLoading(false));
  }, [canManageBilling]);

  if (!canManageBilling) {
    return (
      <Alert tone="danger" title="Access Denied">
        Only the Clinic Owner can view or manage Razorpay subscriptions and
        billing.
      </Alert>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Subscription &amp; Billing (USD)
        </h1>
        <p className="text-sm text-slate-600">
          Managed via Razorpay. Pricing is strictly based on registered clinic
          count (max 5 clinics).
        </p>
      </div>

      <Card
        title="Current Subscription"
        actions={
          sub ? (
            <StatusBadge
              label={`${sub.status} · ${sub.clinic_limit} Clinic${sub.clinic_limit > 1 ? "s" : ""}`}
              tone={sub.status === "active" || sub.status === "trialing" ? "success" : "warning"}
            />
          ) : undefined
        }
      >
        {loading ? (
          <p className="text-sm text-slate-500">Loading subscription…</p>
        ) : sub ? (
          <p className="text-sm text-slate-700">
            Plan: <strong className="uppercase">{sub.plan_type}</strong> (limit:{" "}
            {sub.clinic_limit} clinic{sub.clinic_limit > 1 ? "s" : ""}).
            {sub.trial_ends_at
              ? ` Trial ends ${new Date(sub.trial_ends_at).toLocaleDateString()}.`
              : ""}
          </p>
        ) : (
          <p className="text-sm text-slate-600">
            No active subscription found for this account.
          </p>
        )}
      </Card>

      <div className="grid gap-4 md:grid-cols-3">
        {SUBSCRIPTION_PLANS.map((plan) => (
          <Card
            key={plan.id}
            title={plan.label}
            description={plan.durationLabel}
          >
            <p className="text-sm font-medium text-slate-900">
              {plan.priceSummary}
            </p>
          </Card>
        ))}
      </div>
    </div>
  );
}
