"use client";

import * as React from "react";
import { SubscriptionOptions } from "@/components/billing/SubscriptionOptions";
import {
  startPaidSubscriptionFlow,
  upgradeClinicTierFlow,
} from "@/components/billing/checkout-flow";
import { useClinicAdminContext } from "@/components/layouts/AdminShell";
import { StepUpDialog, isStepUpRequiredResponse } from "@/components/auth/StepUpDialog";
import { LegalAcceptanceCheckbox } from "@/components/legal/LegalAcceptanceCheckbox";
import { Button } from "@/components/ui/Button";
import { Alert, Card, StatusBadge } from "@/components/ui/Primitives";
import { hasClinicPermission } from "@/lib/auth/roles";

interface LiveSubState {
  plan_type: string;
  clinic_limit: number;
  status: string;
  trial_ends_at: string | null;
}

export default function AdminBillingPage() {
  const { clinic, activeRoles, userEmail } = useClinicAdminContext();
  const canManageBilling = hasClinicPermission(
    activeRoles,
    "subscription:manage",
  );
  const [sub, setSub] = React.useState<LiveSubState | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [checkoutInfo, setCheckoutInfo] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [termsAccepted, setTermsAccepted] = React.useState(false);
  const [stepUpOpen, setStepUpOpen] = React.useState(false);

  function ensureTermsAccepted(): boolean {
    if (!termsAccepted) {
      setError(
        "Please accept the Terms of Service and Privacy Notice before continuing.",
      );
      return false;
    }
    return true;
  }

  async function handleStartTrial() {
    setError(null);
    setCheckoutInfo(null);
    if (!ensureTermsAccepted()) return;
    setBusy(true);
    try {
      const res = await fetch("/api/onboarding/owner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "start_trial", acceptTerms: true }),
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
    if (!ensureTermsAccepted()) return;
    setBusy(true);
    try {
      const activated = await startPaidSubscriptionFlow(
        planType,
        clinicLimit,
        userEmail,
        { acceptTerms: true },
      );
      setSub({
        plan_type: activated.plan_type,
        clinic_limit: activated.clinic_limit,
        status: activated.status,
        trial_ends_at: null,
      });
      setCheckoutInfo(
        `Payment received. Your ${activated.plan_type === "six_month" ? "6-month" : "1-month"} plan is active for ${activated.clinic_limit} clinic${activated.clinic_limit > 1 ? "s" : ""}.`,
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to complete checkout.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleUpgradeClinicSize(requestedClinicLimit: number) {
    setError(null);
    setCheckoutInfo(null);
    if (!ensureTermsAccepted()) return;
    setBusy(true);
    try {
      const activated = await upgradeClinicTierFlow(requestedClinicLimit, userEmail, {
        acceptTerms: true,
      });
      setSub({
        plan_type: activated.plan_type,
        clinic_limit: activated.clinic_limit,
        status: activated.status,
        trial_ends_at: null,
      });
      setCheckoutInfo(
        `Payment received. Your plan now covers ${activated.clinic_limit} clinics.`,
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to complete tier upgrade.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleExport() {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/clinics/${clinic.id}/export`, {
        cache: "no-store",
      });
      if (!res.ok) {
        const json = await res.json().catch(() => null);
        if (isStepUpRequiredResponse(res.status, json)) {
          setStepUpOpen(true);
          return;
        }
        setError(json?.error?.message ?? "Unable to export clinic data.");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `coax-export-${clinic.id}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError("Network error while exporting clinic data. Please try again.");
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
        <h1 className="text-2xl font-bold text-coax-text">
          Subscription &amp; Billing (USD)
        </h1>
        <p className="text-sm text-coax-muted">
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
          <p className="text-sm text-coax-subtle">Loading subscription…</p>
        ) : (
          <>
            <div className="mb-4 rounded-lg border border-coax-border bg-coax-bg p-3">
              <LegalAcceptanceCheckbox
                id="billing-legal-accept"
                checked={termsAccepted}
                onChange={setTermsAccepted}
              />
            </div>
            <SubscriptionOptions
              subscription={sub}
              canAct={true}
              busy={busy}
              onStartTrial={handleStartTrial}
              onStartPaidCheckout={handleStartPaidCheckout}
              onUpgradeClinicSize={handleUpgradeClinicSize}
            />
            <div className="mt-6 border-t border-coax-border pt-4">
              <h3 className="text-sm font-semibold text-coax-text">
                Clinic data export
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-coax-muted">
                Download a JSON package of this clinic&apos;s patients,
                treatments, appointments and clinical visits. Available while
                your subscription is active and for 30 days after it ends.
              </p>
              <Button
                variant="outline"
                className="mt-3"
                disabled={busy}
                onClick={() => void handleExport()}
              >
                Export clinic data (JSON)
              </Button>
            </div>
          </>
        )}
      </Card>

      <StepUpDialog
        open={stepUpOpen}
        title="Confirm clinic data export"
        description="Exporting clinical and patient records is a sensitive action. Re-enter your account password to continue. Verification lasts 10 minutes."
        onCancel={() => setStepUpOpen(false)}
        onVerified={() => {
          setStepUpOpen(false);
          void handleExport();
        }}
      />
    </div>
  );
}
