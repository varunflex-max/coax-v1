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

export default function AdminPatientsPage() {
  const { clinic, activeRoles } = useClinicAdminContext();
  const canWrite = hasClinicPermission(activeRoles, "patients:write");

  const [patients, setPatients] = React.useState<PatientRow[]>([]);
  const [search, setSearch] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [showCreate, setShowCreate] = React.useState(false);
  const [fullName, setFullName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [allergies, setAllergies] = React.useState("");
  const [medicalConditions, setMedicalConditions] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const loadPatients = React.useCallback(
    async (q = "", signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const url = q.trim()
          ? `/api/clinics/${clinic.id}/patients?q=${encodeURIComponent(q.trim())}`
          : `/api/clinics/${clinic.id}/patients`;
        const res = await fetch(url, { cache: "no-store", signal });
        const json = await res.json();
        if (!json.ok) {
          setError(json.error?.message ?? "Unable to load patients.");
          return;
        }
        setPatients(json.data ?? []);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError("Unable to load patients.");
      } finally {
        setLoading(false);
      }
    },
    [clinic.id],
  );

  React.useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void loadPatients(search, controller.signal);
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [loadPatients, search]);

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
      const json = await res.json();
      if (!json.ok) {
        setError(json.error?.message ?? "Unable to create patient.");
        return;
      }
      setFullName("");
      setPhone("");
      setEmail("");
      setAllergies("");
      setMedicalConditions("");
      setShowCreate(false);
      await loadPatients(search);
    } catch {
      setError("Network error while creating patient. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Patient Directory
          </h1>
          <p className="text-sm text-slate-600">
            Clinic-isolated patient profiles, allergies, and medical conditions.
          </p>
        </div>
        {canWrite && (
          <Button size="sm" onClick={() => setShowCreate((v) => !v)}>
            {showCreate ? "Cancel" : "+ Add Patient"}
          </Button>
        )}
      </div>

      {error && <Alert tone="danger">{error}</Alert>}

      {showCreate && canWrite && (
        <Card title="Create Clinic Patient">
          <form onSubmit={handleCreatePatient} className="grid gap-4 sm:grid-cols-2">
            <Input
              id="new-pat-name"
              label="Full Name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
            <Input
              id="new-pat-phone"
              label="Phone"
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
            <Input
              id="new-pat-allergies"
              label="Allergies (optional)"
              value={allergies}
              onChange={(e) => setAllergies(e.target.value)}
            />
            <div className="sm:col-span-2">
              <Input
                id="new-pat-conditions"
                label="Medical Conditions (optional)"
                value={medicalConditions}
                onChange={(e) => setMedicalConditions(e.target.value)}
              />
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" disabled={saving}>
                {saving ? "Saving…" : "Save Patient Record"}
              </Button>
            </div>
          </form>
        </Card>
      )}

      <Card title="Clinic Patients">
        <div className="mb-4 max-w-sm">
          <Input
            id="patient-search"
            label="Search Patients"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Name, phone, or email…"
          />
        </div>

        {loading ? (
          <p className="text-sm text-slate-500">Loading patients…</p>
        ) : patients.length === 0 ? (
          <EmptyState
            title="No matching patients"
            description="Try a different search term or create a new patient record."
          />
        ) : (
          <div className="divide-y divide-slate-200">
            {patients.map((patient) => (
              <div
                key={patient.id}
                className="flex flex-wrap items-center justify-between gap-4 py-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/site/${clinic.slug}/admin/patients/${patient.id}`}
                      className="text-sm font-semibold text-teal-800 hover:underline"
                    >
                      {patient.full_name}
                    </Link>
                    {patient.allergies && (
                      <StatusBadge
                        label={`Allergy: ${patient.allergies}`}
                        tone="danger"
                      />
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600">
                    {patient.phone} · {patient.email ?? "No email"}
                  </p>
                </div>
                <Link
                  href={`/site/${clinic.slug}/admin/patients/${patient.id}`}
                  className="text-xs font-medium text-teal-700 hover:underline"
                >
                  Open Profile →
                </Link>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
