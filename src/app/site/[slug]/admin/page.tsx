"use client";

import * as React from "react";
import { useClinicAdminContext } from "@/components/layouts/AdminShell";
import { Alert, Card, EmptyState, StatusBadge } from "@/components/ui/Primitives";
import { hasClinicPermission } from "@/lib/auth/roles";

interface DashboardPayload {
  appointmentCount: number;
  pendingRequestsCount: number;
  patientCount: number;
  clinicalVisitCount: number | null;
  upcomingAppointments: {
    id: string;
    starts_at: string;
    status: string;
    patients?: { full_name?: string } | { full_name?: string }[];
    treatments?: { name?: string } | { name?: string }[];
    clinic_memberships?:
      | { profiles?: { full_name?: string } | { full_name?: string }[] }
      | { profiles?: { full_name?: string } | { full_name?: string }[] }[];
  }[];
  activityFeed: {
    id: string;
    action: string;
    summary: string;
    created_at: string;
  }[];
}

export default function ClinicDashboardPage() {
  const { clinic, activeRoles } = useClinicAdminContext();
  const canSeeClinical = hasClinicPermission(activeRoles, "clinical_notes:read");
  const [data, setData] = React.useState<DashboardPayload | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    setLoading(true);
    setError(null);
    fetch(`/api/clinics/${clinic.id}/dashboard`, { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => {
        if (!json.ok) {
          setError(json.error?.message ?? "Unable to load clinic dashboard.");
          return;
        }
        setData(json.data);
      })
      .catch(() => setError("Unable to load clinic dashboard."))
      .finally(() => setLoading(false));
  }, [clinic.id]);

  if (loading) {
    return <p className="text-sm text-slate-500">Loading clinic dashboard…</p>;
  }

  if (error || !data) {
    return <Alert tone="danger">{error ?? "Unable to load dashboard."}</Alert>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          {clinic.name} — Operations Dashboard
        </h1>
        <p className="text-sm text-slate-600">
          Timezone: {clinic.timezone} · Live clinic-scoped operational metrics
          and activity feed.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card title="Appointments">
          <p className="text-2xl font-bold text-slate-900">
            {data.appointmentCount}
          </p>
          <p className="text-xs text-slate-500">Total recorded</p>
        </Card>
        <Card title="Pending Requests">
          <p className="text-2xl font-bold text-amber-700">
            {data.pendingRequestsCount}
          </p>
          <p className="text-xs text-slate-500">Awaiting reception review</p>
        </Card>
        <Card title="Patients">
          <p className="text-2xl font-bold text-slate-900">
            {data.patientCount}
          </p>
          <p className="text-xs text-slate-500">Clinic-scoped records</p>
        </Card>
        <Card title="Clinical Visits">
          <p className="text-2xl font-bold text-slate-900">
            {canSeeClinical ? (data.clinicalVisitCount ?? 0) : "Restricted"}
          </p>
          <p className="text-xs text-slate-500">
            {canSeeClinical ? "Clinical access active" : "Hidden for role"}
          </p>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Upcoming Appointments">
          {data.upcomingAppointments.length === 0 ? (
            <EmptyState
              title="No appointments yet"
              description="Bookings from the clinic website will appear here."
            />
          ) : (
            <div className="divide-y divide-slate-200">
              {data.upcomingAppointments.map((appt) => {
                const patient = Array.isArray(appt.patients)
                  ? appt.patients[0]
                  : appt.patients;
                const treatment = Array.isArray(appt.treatments)
                  ? appt.treatments[0]
                  : appt.treatments;
                return (
                  <div
                    key={appt.id}
                    className="flex items-center justify-between py-2.5 text-sm"
                  >
                    <div>
                      <p className="font-medium text-slate-900">
                        {patient?.full_name ?? "Patient"}
                      </p>
                      <p className="text-xs text-slate-500">
                        {treatment?.name ?? "Treatment"} ·{" "}
                        {new Date(appt.starts_at).toLocaleString()}
                      </p>
                    </div>
                    <StatusBadge
                      label={appt.status}
                      tone={
                        appt.status === "confirmed"
                          ? "success"
                          : appt.status === "requested"
                            ? "warning"
                            : "neutral"
                      }
                    />
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card title="Staff Activity & Audit Feed">
          {data.activityFeed.length === 0 ? (
            <EmptyState
              title="No activity recorded"
              description="Key clinic actions are logged automatically."
            />
          ) : (
            <ul className="space-y-3 text-sm">
              {data.activityFeed.map((item) => (
                <li
                  key={item.id}
                  className="border-l-2 border-teal-600 pl-3 text-slate-700"
                >
                  <p>{item.summary}</p>
                  <p className="text-xs text-slate-500">
                    {item.action} · {new Date(item.created_at).toLocaleString()}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
