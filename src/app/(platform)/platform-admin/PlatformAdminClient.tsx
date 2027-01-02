"use client";

import * as React from "react";
import Link from "next/link";
import {
  StepUpDialog,
  isStepUpRequiredResponse,
} from "@/components/auth/StepUpDialog";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Input, Select } from "@/components/ui/FormControls";
import { Alert, Card, EmptyState, StatusBadge } from "@/components/ui/Primitives";
import { CoaxLogo } from "@/components/shared/CoaxLogo";
import type { PlatformClinicRow } from "@/modules/contracts";

export function PlatformAdminClient({
  initialClinics,
}: {
  initialClinics: PlatformClinicRow[];
}) {
  const [rows, setRows] = React.useState<PlatformClinicRow[]>(initialClinics);
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [pendingTarget, setPendingTarget] =
    React.useState<PlatformClinicRow | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [stepUpRetry, setStepUpRetry] = React.useState<
    (() => void) | null
  >(null);

  const filtered = rows.filter((row) => {
    const matchesSearch =
      row.clinicName.toLowerCase().includes(search.toLowerCase()) ||
      row.ownerEmail.toLowerCase().includes(search.toLowerCase());
    const matchesStatus =
      statusFilter === "all" || row.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  async function performToggle(target: PlatformClinicRow) {
    setError(null);
    setBusy(true);
    const nextStatus = target.status === "suspended" ? "active" : "suspended";

    try {
      const res = await fetch("/api/platform-admin/clinics", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clinicId: target.id,
          status: nextStatus,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        if (isStepUpRequiredResponse(res.status, json)) {
          setPendingTarget(null);
          setStepUpRetry(() => () => {
            void performToggle(target);
          });
          return;
        }
        setError(json?.error?.message ?? "Unable to update clinic status.");
        return;
      }

      setRows((prev) =>
        prev.map((r) =>
          r.id === target.id ? { ...r, status: nextStatus } : r,
        ),
      );
      setPendingTarget(null);
    } catch {
      setError("Network error while updating clinic status. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmToggle() {
    if (!pendingTarget) return;
    await performToggle(pendingTarget);
  }

  async function handleVerification(
    row: PlatformClinicRow,
    action: "approve" | "reject",
  ) {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(
        `/api/platform-admin/clinics/${row.id}/verification`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action }),
        },
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        if (isStepUpRequiredResponse(res.status, json)) {
          setStepUpRetry(() => () => {
            void handleVerification(row, action);
          });
          return;
        }
        setError(
          json?.error?.message ?? "Unable to update verification status.",
        );
        return;
      }
      const nextStatus = action === "approve" ? "verified" : "rejected";
      setRows((prev) =>
        prev.map((r) =>
          r.id === row.id ? { ...r, verificationStatus: nextStatus } : r,
        ),
      );
    } catch {
      setError("Network error while updating verification status.");
    } finally {
      setBusy(false);
    }
  }

  function verificationTone(status: PlatformClinicRow["verificationStatus"]) {
    if (status === "verified") return "success" as const;
    if (status === "pending") return "warning" as const;
    if (status === "rejected") return "danger" as const;
    return "neutral" as const;
  }

  const activeCount = rows.filter((r) => r.status === "active").length;
  const lockedCount = rows.filter((r) => r.status === "locked").length;
  const suspendedCount = rows.filter((r) => r.status === "suspended").length;
  const pendingVerifyCount = rows.filter(
    (r) => r.verificationStatus === "pending",
  ).length;

  return (
    <div className="coax-page-backdrop min-h-screen">
      <header className="coax-glass sticky top-0 z-30 border-b border-coax-border/80">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              aria-label="COAX Home"
              className="inline-flex items-center rounded-lg py-1 transition-opacity duration-200 hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary"
            >
              <CoaxLogo variant="dark" size="sm" priority />
            </Link>
            <StatusBadge label="Platform Admin" tone="info" />
          </div>
          <Link
            href="/"
            className="inline-flex min-h-11 items-center rounded-full border border-coax-border-input bg-coax-surface px-4 text-xs font-semibold text-coax-text shadow-2xs transition-colors hover:bg-coax-bg sm:min-h-0 sm:h-9"
          >
            Exit to Landing
          </Link>
        </div>
      </header>

      <main className="animate-coax-fade-up mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-coax-primary">
            Operator Console
          </p>
          <h1 className="font-display mt-1 text-3xl font-medium tracking-[-0.025em] text-coax-text sm:text-4xl">
            COAX Platform Administration
          </h1>
          <p className="mt-1 text-sm text-coax-muted">
            View registered clinics, inspect subscription statuses, and suspend
            or reactivate clinics.
          </p>
        </div>

        {/* Non-clinical aggregate stats strip (zero patient or clinical data) */}
        <section
          aria-label="Platform clinic summary"
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
        >
          <div className="coax-glass-card coax-card-interactive rounded-[28px] border p-5 sm:p-6">
            <p className="text-xs font-semibold uppercase tracking-wider text-coax-subtle">
              Total Clinics
            </p>
            <p className="font-display mt-2.5 text-3xl font-medium tabular-nums text-coax-text">
              {rows.length}
            </p>
          </div>
          <div className="coax-glass-card coax-card-interactive rounded-[28px] border p-5 sm:p-6">
            <p className="text-xs font-semibold uppercase tracking-wider text-coax-success">
              Active
            </p>
            <p className="font-display mt-2.5 text-3xl font-medium tabular-nums text-coax-text">
              {activeCount}
            </p>
          </div>
          <div className="coax-glass-card coax-card-interactive rounded-[28px] border p-5 sm:p-6">
            <p className="text-xs font-semibold uppercase tracking-wider text-coax-warning">
              Locked / Pending Verify
            </p>
            <p className="font-display mt-2.5 text-3xl font-medium tabular-nums text-coax-text">
              {lockedCount} <span className="text-sm font-medium text-coax-subtle">/ {pendingVerifyCount}</span>
            </p>
          </div>
          <div className="coax-glass-card coax-card-interactive rounded-[28px] border p-5 sm:p-6">
            <p className="text-xs font-semibold uppercase tracking-wider text-coax-danger">
              Suspended
            </p>
            <p className="font-display mt-2.5 text-3xl font-medium tabular-nums text-coax-text">
              {suspendedCount}
            </p>
          </div>
        </section>

        <Alert tone="info">
          Privacy boundary: Platform Administrators have zero access to private
          patient profiles or clinical visit records.
        </Alert>

        {error && <Alert tone="danger">{error}</Alert>}

        <Card title="Registered Clinics">
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Input
                id="platform-search"
                label="Search Clinic or Owner Email"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by clinic name or email…"
              />
            </div>
            <Select
              id="platform-status"
              label="Status Filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              options={[
                { value: "all", label: "All Statuses" },
                { value: "active", label: "Active" },
                { value: "locked", label: "Locked (Trial Expired)" },
                { value: "suspended", label: "Suspended" },
              ]}
            />
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              title="No matching clinics"
              description="No registered clinics match your current search or filter."
            />
          ) : (
            <>
              {/* Mobile stacked cards */}
              <div className="space-y-3 md:hidden">
                {filtered.map((row) => (
                  <div
                    key={row.id}
                    className="space-y-3 rounded-2xl border border-coax-border bg-coax-bg/60 p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="break-words font-semibold text-coax-text">
                          {row.clinicName}
                        </p>
                        <p className="break-words text-xs text-coax-subtle">
                          {row.slug}.coax.com · {row.planLabel}
                        </p>
                      </div>
                      <StatusBadge
                        label={row.status}
                        tone={
                          row.status === "active"
                            ? "success"
                            : row.status === "locked"
                              ? "warning"
                              : "danger"
                        }
                      />
                    </div>
                    <p className="break-all text-xs text-coax-muted">{row.ownerEmail}</p>
                    {row.verificationStatus &&
                      row.verificationStatus !== "unverified" && (
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge
                            label={`Verification: ${row.verificationStatus}`}
                            tone={verificationTone(row.verificationStatus)}
                          />
                          {row.verificationStatus === "pending" && (
                            <>
                              <Button
                                size="sm"
                                disabled={busy}
                                onClick={() =>
                                  void handleVerification(row, "approve")
                                }
                              >
                                Approve
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                onClick={() =>
                                  void handleVerification(row, "reject")
                                }
                              >
                                Reject
                              </Button>
                            </>
                          )}
                        </div>
                      )}
                    <Button
                      size="md"
                      className="w-full"
                      disabled={busy}
                      variant={
                        row.status === "suspended" ? "outline" : "danger"
                      }
                      onClick={() => setPendingTarget(row)}
                    >
                      {row.status === "suspended"
                        ? "Reactivate Clinic"
                        : "Suspend Clinic"}
                    </Button>
                  </div>
                ))}
              </div>

              {/* Desktop table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-coax-border text-xs uppercase text-coax-subtle">
                    <tr>
                      <th className="py-2.5 pr-4">Clinic</th>
                      <th className="py-2.5 pr-4">Owner Email</th>
                      <th className="py-2.5 pr-4">Plan</th>
                      <th className="py-2.5 pr-4">Status</th>
                      <th className="py-2.5 pr-4">Verification</th>
                      <th className="py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-coax-border">
                    {filtered.map((row) => (
                      <tr key={row.id}>
                        <td className="py-3 pr-4 font-medium text-coax-text">
                          {row.clinicName}
                          <div className="text-xs text-coax-subtle">
                            {row.slug}.coax.com
                          </div>
                        </td>
                        <td className="py-3 pr-4 text-coax-muted">
                          {row.ownerEmail}
                        </td>
                        <td className="py-3 pr-4 text-coax-muted">
                          {row.planLabel}
                        </td>
                        <td className="py-3 pr-4">
                          <StatusBadge
                            label={row.status}
                            tone={
                              row.status === "active"
                                ? "success"
                                : row.status === "locked"
                                  ? "warning"
                                  : "danger"
                            }
                          />
                        </td>
                        <td className="py-3 pr-4">
                          <div className="flex flex-wrap items-center gap-2">
                            <StatusBadge
                              label={row.verificationStatus ?? "unverified"}
                              tone={verificationTone(row.verificationStatus)}
                            />
                            {row.verificationStatus === "pending" && (
                              <>
                                <Button
                                  size="sm"
                                  disabled={busy}
                                  onClick={() =>
                                    void handleVerification(row, "approve")
                                  }
                                >
                                  Approve
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={busy}
                                  onClick={() =>
                                    void handleVerification(row, "reject")
                                  }
                                >
                                  Reject
                                </Button>
                              </>
                            )}
                          </div>
                          {row.legalBusinessName && (
                            <p className="mt-1 text-xs text-coax-subtle">
                              {row.legalBusinessName}
                              {row.registrationNumber
                                ? ` · ${row.registrationNumber}`
                                : ""}
                            </p>
                          )}
                        </td>
                        <td className="py-3 text-right">
                          <Button
                            size="sm"
                            disabled={busy}
                            variant={
                              row.status === "suspended" ? "outline" : "danger"
                            }
                            onClick={() => setPendingTarget(row)}
                          >
                            {row.status === "suspended" ? "Reactivate" : "Suspend"}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </Card>
      </main>

      <ConfirmDialog
        open={Boolean(pendingTarget)}
        title={
          pendingTarget?.status === "suspended"
            ? "Reactivate Clinic?"
            : "Suspend Clinic?"
        }
        description={
          pendingTarget?.status === "suspended"
            ? `Restore public website and /admin access for ${pendingTarget?.clinicName}?`
            : `Lock public website and /admin access for ${pendingTarget?.clinicName}? All clinic data will be retained.`
        }
        confirmLabel={
          pendingTarget?.status === "suspended" ? "Reactivate" : "Suspend"
        }
        confirmVariant={
          pendingTarget?.status === "suspended" ? "primary" : "danger"
        }
        loading={busy}
        onCancel={() => setPendingTarget(null)}
        onConfirm={handleConfirmToggle}
      />

      <StepUpDialog
        open={Boolean(stepUpRetry)}
        title="Confirm sensitive Platform Admin action"
        description="Suspending/reactivating clinics and recording verification decisions require fresh password re-authentication or AAL2 MFA."
        onCancel={() => setStepUpRetry(null)}
        onVerified={() => {
          const retry = stepUpRetry;
          setStepUpRetry(null);
          retry?.();
        }}
      />
    </div>
  );
}
