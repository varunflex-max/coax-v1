"use client";

import * as React from "react";
import Link from "next/link";
import { useClinicAdminContext } from "@/components/layouts/AdminShell";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormControls";
import { Alert, Card, EmptyState, StatusBadge } from "@/components/ui/Primitives";
import { hasClinicPermission } from "@/lib/auth/roles";

interface PatientRow {
  id: string;
  full_name: string;
  email: string | null;
  phone: string;
  date_of_birth: string | null;
  medical_conditions: string | null;
  allergies: string | null;
}

interface PaginationInfo {
  limit: number;
  offset: number;
  total: number;
  hasMore: boolean;
  nextCursor?: string;
}

export default function AdminPatientsPage() {
  const { clinic, activeRoles } = useClinicAdminContext();
  const canWrite = hasClinicPermission(activeRoles, "patients:write");

  const [patients, setPatients] = React.useState<PatientRow[]>([]);
  const [search, setSearch] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [pagination, setPagination] = React.useState<PaginationInfo | null>(null);

  const [showCreate, setShowCreate] = React.useState(false);
  const [fullName, setFullName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [allergies, setAllergies] = React.useState("");
  const [medicalConditions, setMedicalConditions] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const loadPatients = React.useCallback(
    async (q = "", signal?: AbortSignal, offset = 0) => {
      setError(null);
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (q.trim()) params.set("q", q.trim());
        params.set("limit", "20");
        params.set("offset", String(offset));
        const url = `/api/clinics/${clinic.id}/patients?${params.toString()}`;
        const res = await fetch(url, { cache: "no-store", signal });
        const json = await res.json();
        if (!json.ok) {
          setError(json.error?.message ?? "Unable to load patients.");
          return;
        }
        const response = json.data as { data: PatientRow[]; pagination: PaginationInfo };
        if (offset === 0) {
          setPatients(response.data);
        } else {
          setPatients((prev) => [...prev, ...response.data]);
        }
        setPagination(response.pagination);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError("Unable to load patients.");
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [clinic.id],
  );

  React.useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void loadPatients(search, controller.signal, 0);
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [loadPatients, search]);

  const handleLoadMore = React.useCallback(() => {
    if (pagination?.hasMore && !loading) {
      loadPatients(search, undefined, pagination.offset + pagination.limit);
    }
  }, [loadPatients, search, loading, pagination]);

  async function handleCreatePatient(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/clinics/${clinic.id}/patients`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          phone,
          email: email || undefined,
          allergies: allergies || undefined,
          medicalConditions: medicalConditions || undefined,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setError(json?.error?.message ?? "Unable to create patient.");
        return;
      }
      setFullName("");
      setPhone("");
      setEmail("");
      setAllergies("");
      setMedicalConditions("");
      setShowCreate(false);
      await loadPatients(search, undefined, 0);
    } catch {
      setError("Network error while creating patient. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-h1 text-coax-text">Patients</h1>
          <p className="mt-0.5 text-sm tabular-nums text-coax-muted">
            {loading
              ? "Loading records…"
              : `${pagination?.total ?? patients.length} record${(pagination?.total ?? patients.length) === 1 ? "" : "s"}${
                  search.trim() ? " matching your search" : ""
                }${pagination?.hasMore ? " — load more below" : ""}.`}
          </p>
        </div>
        {canWrite && (
          <Button size="sm" onClick={() => setShowCreate((v) => !v)}>
            {showCreate ? "Close new patient form" : "Add patient"}
          </Button>
        )}
      </div>

      {error && (
        <Alert tone="danger">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{error}</span>
            <Button size="sm" variant="outline" onClick={() => void loadPatients(search, undefined, 0)}>
              Retry
            </Button>
          </div>
        </Alert>
      )}

      {showCreate && canWrite && (
        <Card title="New patient record">
          <form onSubmit={handleCreatePatient} className="grid gap-4 sm:grid-cols-2">
            <Input
              id="new-pat-name"
              label="Full name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
            <Input
              id="new-pat-phone"
              label="Phone"
              type="tel"
              autoComplete="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
            <Input
              id="new-pat-email"
              label="Email (optional)"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <div className="grid gap-4 border-t border-coax-border pt-4 sm:col-span-2 sm:grid-cols-2">
              <Input
                id="new-pat-allergies"
                label="Allergies (optional)"
                value={allergies}
                onChange={(e) => setAllergies(e.target.value)}
              />
              <Input
                id="new-pat-conditions"
                label="Medical conditions (optional)"
                value={medicalConditions}
                onChange={(e) => setMedicalConditions(e.target.value)}
              />
              <p className="text-xs text-coax-subtle sm:col-span-2">
                Allergies and medical conditions are safety-critical: they are
                pinned above the patient’s record for every role that can open
                it.
              </p>
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" loading={saving}>
                {saving ? "Saving…" : "Save patient record"}
              </Button>
            </div>
          </form>
        </Card>
      )}

      <div className="coax-glass-panel rounded-2xl border">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-coax-border px-4 py-3">
          <div className="w-full max-w-sm">
            <Input
              id="patient-search"
              label="Search patients"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Name, phone, or email"
            />
          </div>
          {loading && (
            <span role="status" className="pb-1 text-xs text-coax-subtle">
              Searching…
            </span>
          )}
        </div>

        {loading && patients.length === 0 ? (
          <div className="divide-y divide-coax-border" role="status" aria-label="Loading patients">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="px-4 py-4">
                <div className="coax-skeleton h-3.5 w-40 rounded" />
                <div className="coax-skeleton mt-2 h-3 w-56 rounded" />
              </div>
            ))}
          </div>
        ) : patients.length === 0 ? (
          <div className="p-4">
            <EmptyState
              title={search.trim() ? "No patients match that search" : "No patients yet"}
              description={
                search.trim()
                  ? "Check the spelling, try a phone number, or clear the search to see everyone."
                  : "Patients appear here when you add them, or when someone books through your clinic website."
              }
              action={
                search.trim() ? (
                  <Button variant="outline" size="sm" onClick={() => setSearch("")}>
                    Clear search
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="hidden w-full border-collapse text-sm md:table">
                <thead>
                  <tr className="border-b border-coax-border bg-coax-bg text-left text-xs font-medium uppercase tracking-wide text-coax-subtle">
                    <th className="px-4 py-2.5">Patient</th>
                    <th className="px-4 py-2.5">Contact</th>
                    <th className="px-4 py-2.5">Safety flags</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-coax-border">
                  {patients.map((patient) => (
                    <tr key={patient.id} className="hover:bg-coax-bg">
                      <td className="px-4 py-3">
                        <Link
                          href={`/site/${clinic.slug}/admin/patients/${patient.id}`}
                          className="rounded-sm font-medium text-coax-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary focus-visible:ring-offset-2"
                        >
                          {patient.full_name}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-coax-muted">
                        <span className="block whitespace-nowrap tabular-nums">{patient.phone}</span>
                        <span className="block truncate text-xs text-coax-subtle">
                          {patient.email ?? "No email"}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {patient.allergies ? (
                          <StatusBadge label="Allergy on file" tone="danger" />
                        ) : (
                          <span className="text-xs text-coax-subtle">None recorded</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <ul className="divide-y divide-coax-border md:hidden">
                {patients.map((patient) => (
                  <li key={patient.id}>
                    <Link
                      href={`/site/${clinic.slug}/admin/patients/${patient.id}`}
                      className="block min-h-11 px-4 py-3 hover:bg-coax-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-coax-primary"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-coax-primary">
                            {patient.full_name}
                          </p>
                          <p className="mt-0.5 truncate text-xs tabular-nums text-coax-muted">
                            {patient.phone}
                            {patient.email ? ` · ${patient.email}` : ""}
                          </p>
                        </div>
                        {patient.allergies && (
                          <StatusBadge label="Allergy" tone="danger" />
                        )}
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            {pagination?.hasMore && (
              <div className="border-t border-coax-border px-4 py-3">
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={handleLoadMore}
                  disabled={loading}
                >
                  {loading ? "Loading…" : `Load ${pagination.limit} more records`}
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}