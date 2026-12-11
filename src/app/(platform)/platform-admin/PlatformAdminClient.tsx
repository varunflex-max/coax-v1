"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Input, Select } from "@/components/ui/FormControls";
import { Alert, Card, EmptyState, StatusBadge } from "@/components/ui/Primitives";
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

  const filtered = rows.filter((row) => {
    const matchesSearch =
      row.clinicName.toLowerCase().includes(search.toLowerCase()) ||
      row.ownerEmail.toLowerCase().includes(search.toLowerCase());
    const matchesStatus =
      statusFilter === "all" || row.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  async function handleConfirmToggle() {
    if (!pendingTarget) return;
    setError(null);
    setBusy(true);
    const nextStatus =
      pendingTarget.status === "suspended" ? "active" : "suspended";

    try {
      const res = await fetch("/api/platform-admin/clinics", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clinicId: pendingTarget.id,
          status: nextStatus,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(json.error?.message ?? "Unable to update clinic status.");
        return;
      }

      setRows((prev) =>
        prev.map((r) =>
          r.id === pendingTarget.id ? { ...r, status: nextStatus } : r,
        ),
      );
      setPendingTarget(null);
    } catch {
      setError("Network error while updating clinic status. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="text-lg font-bold text-teal-700">COAX</span>
            <StatusBadge label="Platform Admin" tone="info" />
          </div>
          <Link href="/" className="text-sm text-slate-600 hover:text-teal-700">
            Exit to Landing
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-6 py-10">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            COAX Platform Administration
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            View registered clinics, inspect subscription statuses, and suspend
            or reactivate clinics.
          </p>
        </div>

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
                    className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900">
                          {row.clinicName}
                        </p>
                        <p className="text-xs text-slate-500">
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
                    <p className="text-xs text-slate-600">{row.ownerEmail}</p>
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
                  <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2.5 pr-4">Clinic</th>
                      <th className="py-2.5 pr-4">Owner Email</th>
                      <th className="py-2.5 pr-4">Plan</th>
                      <th className="py-2.5 pr-4">Status</th>
                      <th className="py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filtered.map((row) => (
                      <tr key={row.id}>
                        <td className="py-3 pr-4 font-medium text-slate-900">
                          {row.clinicName}
                          <div className="text-xs text-slate-500">
                            {row.slug}.coax.com
                          </div>
                        </td>
                        <td className="py-3 pr-4 text-slate-600">
                          {row.ownerEmail}
                        </td>
                        <td className="py-3 pr-4 text-slate-600">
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
        onCancel={() => setPendingTarget(null)}
        onConfirm={handleConfirmToggle}
      />
    </div>
  );
}
