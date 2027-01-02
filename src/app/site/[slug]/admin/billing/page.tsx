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
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Alert, Card, EmptyState, StatusBadge } from "@/components/ui/Primitives";
import { hasClinicPermission } from "@/lib/auth/roles";

function formatStatusLabel(status: string): string {
  return status.replaceAll("_", " ").replace(/^\w/, (c) => c.toUpperCase());
}

interface LiveSubState {
  plan_type: string;
  clinic_limit: number;
  pending_clinic_limit?: number | null;
  status: string;
  trial_ends_at: string | null;
  current_period_end?: string | null;
  cancel_at_period_end?: boolean;
}

interface PaymentRecord {
  id: string;
  razorpay_payment_id: string;
  amount_cents: number;
  currency: string;
  plan_type: string;
  clinic_limit: number;
  kind: "subscription" | "upgrade";
  status: string;
  created_at: string;
}

export default function AdminBillingPage() {
  const { clinic, activeRoles, userEmail } = useClinicAdminContext();
  const canManageBilling = hasClinicPermission(
    activeRoles,
    "subscription:manage",
  );
  const [sub, setSub] = React.useState<LiveSubState | null>(null);
  const [payments, setPayments] = React.useState<PaymentRecord[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [checkoutInfo, setCheckoutInfo] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [termsAccepted, setTermsAccepted] = React.useState(false);
  const [stepUpOpen, setStepUpOpen] = React.useState(false);
  const [confirmCancelOpen, setConfirmCancelOpen] = React.useState(false);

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
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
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
        pending_clinic_limit: null,
        status: activated.status,
        trial_ends_at: null,
        current_period_end: activated.current_period_end,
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
        pending_clinic_limit: null,
        status: activated.status,
        trial_ends_at: null,
        current_period_end: activated.current_period_end,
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

  async function handleClearPendingUpgrade() {
    setError(null);
    setCheckoutInfo(null);
    setBusy(true);
    try {
      const res = await fetch("/api/onboarding/owner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "clear_pending_upgrade" }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setError(json?.error?.message ?? "Unable to cancel pending upgrade.");
        return;
      }
      setSub(json.data);
      setCheckoutInfo("Pending clinic tier upgrade cancelled.");
    } catch {
      setError("Unable to cancel pending upgrade.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCancelSubscription() {
    setError(null);
    setCheckoutInfo(null);
    setBusy(true);
    try {
      const res = await fetch("/api/onboarding/owner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel_subscription" }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setError(json?.error?.message ?? "Unable to cancel subscription.");
        return;
      }
      setSub(json.data);
      setCheckoutInfo(
        "Subscription marked to cancel at the end of the current period. Access continues until then.",
      );
    } catch {
      setError("Unable to cancel subscription.");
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
      link.download = `coax-export-${clinic.slug}.json`;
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

  const loadBilling = React.useCallback(() => {
    if (!canManageBilling) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    fetch("/api/onboarding/owner", { cache: "no-store" })
      .then((res) => res.json().catch(() => null))
      .then((json) => {
        if (!json?.ok) {
          setError(json?.error?.message ?? "Unable to load billing status.");
          return;
        }
        if (json.data?.subscription) {
          setSub(json.data.subscription);
        }
        if (Array.isArray(json.data?.payments)) {
          setPayments(json.data.payments);
        }
      })
      .catch(() => setError("Unable to load billing status."))
      .finally(() => setLoading(false));
  }, [canManageBilling]);

  React.useEffect(() => {
    loadBilling();
  }, [loadBilling]);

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
        <h1 className="font-display text-balance text-xl font-semibold tracking-[-0.02em] text-coax-text sm:text-2xl">
          Subscription &amp; Billing (USD)
        </h1>
        <p className="mt-0.5 text-sm text-coax-muted">
          Choose between the 7-day free trial or a paid subscription sized for
          your clinic count (1–5 clinics).
        </p>
      </div>

      {error && (
        <Alert tone="danger">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{error}</span>
            <Button size="sm" variant="outline" onClick={() => loadBilling()}>
              Retry
            </Button>
          </div>
        </Alert>
      )}
      {checkoutInfo && <Alert tone="info">{checkoutInfo}</Alert>}

      <Card
        title="Current Subscription"
        actions={
          sub ? (
            <StatusBadge
              label={`${formatStatusLabel(sub.status)} · ${sub.clinic_limit} Clinic${sub.clinic_limit > 1 ? "s" : ""}`}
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
          <div role="status" aria-live="polite" className="space-y-3">
            <div className="coax-skeleton h-12 w-full rounded-xl" />
            <div className="coax-skeleton h-32 w-full rounded-xl" />
            <span className="sr-only">Loading subscription…</span>
          </div>
        ) : (
          <>
            <div className="mb-4 rounded-xl border border-coax-border bg-coax-bg p-3">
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
              onClearPendingUpgrade={handleClearPendingUpgrade}
            />
            {sub && sub.status !== "cancelled" && (
              <div className="mt-6 border-t border-coax-border pt-4">
                <h3 className="text-sm font-semibold text-coax-text">
                  Cancel subscription
                </h3>
                {sub.cancel_at_period_end ? (
                  <p className="mt-1 text-xs text-coax-muted">
                    Cancellation is scheduled at the end of your current billing period. Your clinic data remains retained and exportable for 30 days after expiry.
                  </p>
                ) : (
                  <>
                    <p className="mt-1 text-xs leading-relaxed text-coax-muted">
                      Keep full access through the end of your current billing period with no mid-cycle refund. Renew anytime to keep your clinic active.
                    </p>
                    <Button
                      variant="outline"
                      className="mt-3 border-coax-danger-border text-coax-danger hover:bg-coax-danger-bg hover:border-coax-danger"
                      loading={busy}
                      onClick={() => setConfirmCancelOpen(true)}
                    >
                      Cancel at period end
                    </Button>
                  </>
                )}
              </div>
            )}
            <div className="mt-6 border-t border-coax-border pt-4">
              <h3 className="text-sm font-semibold text-coax-text">
                Clinic data export
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-coax-muted">
                Download a JSON package of this clinic’s patients,
                treatments, appointments and clinical visits. Available while
                your subscription is active and for 30 days after it ends.
              </p>
              <Button
                variant="outline"
                className="mt-3"
                loading={busy}
                onClick={() => void handleExport()}
              >
                Export clinic data (JSON)
              </Button>
            </div>
          </>
        )}
      </Card>

      <Card title="Payment History">
        {loading ? (
          <div role="status" aria-live="polite" className="space-y-2">
            <div className="coax-skeleton h-10 w-full rounded-xl" />
            <div className="coax-skeleton h-10 w-full rounded-xl" />
            <span className="sr-only">Loading payment history…</span>
          </div>
        ) : payments.length === 0 ? (
          <EmptyState
            title="No completed payments yet"
            description="Paid subscription invoices and tier upgrades will appear here once completed."
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-coax-border text-xs uppercase tracking-[0.04em] text-coax-subtle">
                  <tr>
                    <th className="py-2 pr-4 font-medium">Date</th>
                    <th className="py-2 pr-4 font-medium">Type</th>
                    <th className="py-2 pr-4 font-medium">Plan</th>
                    <th className="py-2 pr-4 font-medium">Amount</th>
                    <th className="py-2 pr-4 font-medium">Status</th>
                    <th className="py-2 font-medium">Payment ID</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-coax-border">
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td className="whitespace-nowrap py-2 pr-4 text-xs tabular-nums text-coax-muted">
                        {new Date(p.created_at).toLocaleDateString()}
                      </td>
                      <td className="whitespace-nowrap py-2 pr-4 capitalize">{p.kind}</td>
                      <td className="whitespace-nowrap py-2 pr-4 tabular-nums">
                        {p.plan_type === "six_month" ? "6-month" : "1-month"} ·{" "}
                        {p.clinic_limit} clinic{p.clinic_limit > 1 ? "s" : ""}
                      </td>
                      <td className="whitespace-nowrap py-2 pr-4 tabular-nums">
                        ${(p.amount_cents / 100).toFixed(2)} {p.currency}
                      </td>
                      <td className="whitespace-nowrap py-2 pr-4">
                        <StatusBadge
                          label={formatStatusLabel(p.status)}
                          tone={p.status === "paid" ? "success" : "warning"}
                        />
                      </td>
                      <td className="whitespace-nowrap py-2 font-mono text-xs tabular-nums text-coax-subtle">
                        {p.razorpay_payment_id}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="divide-y divide-coax-border md:hidden">
              {payments.map((p) => (
                <li key={p.id} className="space-y-1.5 py-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold tabular-nums text-coax-text">
                        ${(p.amount_cents / 100).toFixed(2)} {p.currency}
                      </p>
                      <p className="text-xs tabular-nums text-coax-muted">
                        {new Date(p.created_at).toLocaleDateString()} ·{" "}
                        {p.plan_type === "six_month" ? "6-month" : "1-month"} ·{" "}
                        {p.clinic_limit} clinic{p.clinic_limit > 1 ? "s" : ""}
                      </p>
                    </div>
                    <StatusBadge
                      label={formatStatusLabel(p.status)}
                      tone={p.status === "paid" ? "success" : "warning"}
                    />
                  </div>
                  <p className="truncate font-mono text-[11px] tabular-nums text-coax-subtle">
                    {p.razorpay_payment_id}
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      <ConfirmDialog
        open={confirmCancelOpen}
        title="Cancel subscription at period end?"
        description="Your clinic keeps full access through the end of the current billing period with no mid-cycle refund. Data remains retained and exportable for 30 days after expiry."
        confirmLabel="Cancel subscription"
        confirmVariant="danger"
        loading={busy}
        onCancel={() => setConfirmCancelOpen(false)}
        onConfirm={() => {
          setConfirmCancelOpen(false);
          void handleCancelSubscription();
        }}
      />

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
