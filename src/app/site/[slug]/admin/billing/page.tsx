"use client";

import * as React from "react";
import { SubscriptionOptions } from "@/components/billing/SubscriptionOptions";
import { useClinicAdminContext } from "@/components/layouts/AdminShell";
import { Alert, Card, StatusBadge } from "@/components/ui/Primitives";
import { hasClinicPermission } from "@/lib/auth/roles";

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
  const [error, setError] = React.useState<string | null>(null);
  const [checkoutInfo, setCheckoutInfo] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  async function handleStartTrial() {
    setError(null);
    setCheckoutInfo(null);
    setBusy(true);
    try {
      const res = await fetch("/api/onboarding/owner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "start_trial" }),
      });
      const json = await res.json();
      if (!json?.ok) {
        setError(json?.error?.message ?? "Unable to activate 7-day trial.");
        return;
      }
      setSub(json.data);
      setCheckoutInfo("7-day free trial activated on your account.");
    } catch {
      setError("Unable to activate 7-day trial.");
    } finally {
      setBusy(false);
    }
  }

  async function handleStartPaidCheckout(
    planType: "monthly" | "six_month",
    clinicLimit: number,
  ) {
    setError(null);
    setCheckoutInfo(null);
    setBusy(true);
    try {
      const res = await fetch("/api/onboarding/owner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_checkout",
          planType,
          clinicLimit,
        }),
      });
      const json = await res.json();
      if (!json?.ok) {
        setError(json?.error?.message ?? "Unable to initiate checkout.");
        return;
      }
      setCheckoutInfo(
        `USD order ${json.data.orderId} created for ${clinicLimit} clinic(s) ($${json.data.amountUsd} USD). Complete payment to activate.`,
      );
    } catch {
      setError("Unable to initiate checkout.");
    } finally {
      setBusy(false);
    }
  }

  async function handleUpgradeClinicSize(requestedClinicLimit: number) {
    setError(null);
    setCheckoutInfo(null);
    setBusy(true);
    try {
      const res = await fetch("/api/onboarding/owner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "upgrade_tier",
          requestedClinicLimit,
        }),
      });
      const json = await res.json();
      if (!json?.ok) {
        setError(json?.error?.message ?? "Unable to initiate tier upgrade.");
        return;
      }
      setCheckoutInfo(
        `Upgrade order ${json.data.orderId} created for ${requestedClinicLimit} clinics ($${json.data.differenceUsd} USD difference).`,
      );
    } catch {
      setError("Unable to initiate tier upgrade.");
    } finally {
      setBusy(false);
    }
  }

  React.useEffect(() => {
    if (!canManageBilling) {
      setLoading(false);
      return;
    }
    fetch("/api/onboarding/owner", { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => {
        if (!json?.ok) {
          setError(json?.error?.message ?? "Unable to load billing status.");
          return;
        }
        if (json.data?.subscription) {
          setSub(json.data.subscription);
        }
      })
      .catch(() => setError("Unable to load billing status."))
      .finally(() => setLoading(false));
  }, [canManageBilling]);

  if (!canManageBilling) {
    return (
      <Alert tone="danger" title="Access Denied">
        Only the Clinic Owner can view or manage subscriptions and billing.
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
          Choose between the 7-day free trial or a paid subscription sized for
          your clinic count (1–5 clinics).
        </p>
      </div>

      {error && <Alert tone="danger">{error}</Alert>}
      {checkoutInfo && <Alert tone="info">{checkoutInfo}</Alert>}

      <Card
        title="Current Subscription"
        actions={
          sub ? (
            <StatusBadge
              label={`${sub.status} · ${sub.clinic_limit} Clinic${sub.clinic_limit > 1 ? "s" : ""}`}
              tone={
                sub.status === "active" || sub.status === "trialing"
                  ? "success"
                  : "warning"
              }
            />
          ) : undefined
        }
      >
        {loading ? (
          <p className="text-sm text-slate-500">Loading subscription…</p>
        ) : (
          <SubscriptionOptions
            subscription={sub}
            canAct={true}
            busy={busy}
            onStartTrial={handleStartTrial}
            onStartPaidCheckout={handleStartPaidCheckout}
            onUpgradeClinicSize={handleUpgradeClinicSize}
          />
        )}
      </Card>
    </div>
  );
}
