"use client";

import * as React from "react";
import Link from "next/link";
import { useClinicAdminContext } from "@/components/layouts/AdminShell";
import { Button } from "@/components/ui/Button";
import { Alert, EmptyState, StatusBadge } from "@/components/ui/Primitives";
import {
  appointmentStatusLabel,
  appointmentStatusTone,
  relationName,
} from "@/lib/appointments/status-display";
import { hasClinicPermission } from "@/lib/auth/roles";

interface AppointmentItem {
  id: string;
  starts_at: string;
  status: string;
  booking_type: string;
  patients?: { full_name?: string } | { full_name?: string }[];
  treatments?: { name?: string } | { name?: string }[];
  clinic_memberships?:
    | { profiles?: { full_name?: string } | { full_name?: string }[] }
    | { profiles?: { full_name?: string } | { full_name?: string }[] }[];
}

interface DashboardPayload {
  appointmentCount: number;
  pendingRequestsCount: number;
  patientCount: number;
  clinicalVisitCount: number | null;
  upcomingAppointments: AppointmentItem[];
  activityFeed: {
    id: string;
    action: string;
    summary: string;
    created_at: string;
  }[];
}

function dentistOf(appt: AppointmentItem): string {
  const membership = Array.isArray(appt.clinic_memberships)
    ? appt.clinic_memberships[0]
    : appt.clinic_memberships;
  return relationName(membership?.profiles, "Unassigned");
}

function Metric({
  label,
  value,
  hint,
}: {
  label: string;
  value: number | string;
  hint?: string;
}) {
  return (
    <div className="flex-1 px-4 py-3 first:pl-0 last:pr-0">
      <p className="text-xs font-medium uppercase tracking-wide text-coax-subtle">
        {label}
      </p>
      <p className="mt-1 text-xl font-semibold tabular-nums text-coax-text">
        {value}
      </p>
      {hint && <p className="mt-0.5 text-xs text-coax-subtle">{hint}</p>}
    </div>
  );
}

export default function ClinicDashboardPage() {
  const { clinic, activeRoles } = useClinicAdminContext();
  const canSeeClinical = hasClinicPermission(activeRoles, "clinical_notes:read");
  const canWriteAppointments = hasClinicPermission(
    activeRoles,
    "appointments:write",
  );

  const [data, setData] = React.useState<DashboardPayload | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/clinics/${clinic.id}/dashboard`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!json.ok) {
        setError(json.error?.message ?? "Unable to load the dashboard.");
        return;
      }
      setData(json.data);
    } catch {
      setError("Unable to reach the server. Check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }, [clinic.id]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const basePath = `/site/${clinic.slug}/admin`;

  if (loading) {
    return (
      <div role="status" aria-label="Loading dashboard" className="space-y-4">
        <div className="h-8 w-56 animate-pulse rounded bg-coax-border" />
        <div className="h-20 animate-pulse rounded-lg border border-coax-border bg-coax-surface" />
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="h-56 animate-pulse rounded-lg border border-coax-border bg-coax-surface" />
          <div className="h-56 animate-pulse rounded-lg border border-coax-border bg-coax-surface" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <Alert tone="danger" title="Dashboard unavailable">
        <p>{error ?? "Unable to load the dashboard."}</p>
        <Button size="sm" variant="outline" className="mt-3" onClick={() => void load()}>
          Retry
        </Button>
      </Alert>
    );
  }

  const pending = data.upcomingAppointments.filter(
    (a) => a.status === "requested",
  );
  const todayKey = new Date().toDateString();
  const todayAppointments = data.upcomingAppointments.filter(
    (a) => new Date(a.starts_at).toDateString() === todayKey,
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-coax-text">{clinic.name}</h1>
          <p className="mt-0.5 text-sm text-coax-muted">
            {new Date().toLocaleDateString(undefined, {
              weekday: "long",
              day: "numeric",
              month: "long",
            })}
            <span className="mx-1.5 text-coax-muted">·</span>
            {clinic.timezone}
          </p>
        </div>
        {canWriteAppointments && (
          <Button size="sm" variant="outline" onClick={() => void load()}>
            Refresh
          </Button>
        )}
      </div>

      {pending.length > 0 && (
        <section
          aria-labelledby="pending-heading"
          className="rounded-lg border border-amber-300 bg-amber-50 p-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2
                id="pending-heading"
                className="text-sm font-semibold text-amber-900"
              >
                {data.pendingRequestsCount} booking
                {data.pendingRequestsCount === 1 ? "" : "s"} waiting for approval
              </h2>
              <p className="mt-0.5 text-xs text-amber-800">
                These patients are holding a requested slot until someone
                confirms or declines.
              </p>
            </div>
            <Link
              href={`${basePath}/appointments`}
              className="text-xs font-semibold text-amber-900 underline underline-offset-2"
            >
              Review in Appointments
            </Link>
          </div>
          <ul className="mt-3 divide-y divide-amber-200/70">
            {pending.slice(0, 3).map((appt) => (
              <li
                key={appt.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
              >
                <span className="text-amber-950">
                  <span className="font-medium">
                    {relationName(appt.patients, "Patient")}
                  </span>
                  <span className="mx-1.5 text-amber-400">·</span>
                  {relationName(appt.treatments, "Treatment")}
                </span>
                <span className="tabular-nums text-xs text-amber-800">
                  {new Date(appt.starts_at).toLocaleString(undefined, {
                    day: "numeric",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section
        aria-label="Clinic totals"
        className="flex flex-wrap divide-y divide-coax-border rounded-lg border border-coax-border bg-coax-surface sm:flex-nowrap sm:divide-y-0 sm:divide-x"
      >
        <Metric
          label="Today"
          value={todayAppointments.length}
          hint="Scheduled from now on"
        />
        <Metric
          label="All appointments"
          value={data.appointmentCount}
          hint="Recorded in this clinic"
        />
        <Metric
          label="Patients"
          value={data.patientCount}
          hint="Active records"
        />
        {canSeeClinical && (
          <Metric
            label="Clinical visits"
            value={data.clinicalVisitCount ?? 0}
            hint="Visible to your role"
          />
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-lg border border-coax-border bg-coax-surface">
          <header className="flex items-center justify-between border-b border-coax-border px-4 py-3">
            <h2 className="text-sm font-semibold text-coax-text">Next up</h2>
            <Link
              href={`${basePath}/appointments`}
              className="text-xs font-medium text-coax-primary hover:underline"
            >
              All appointments
            </Link>
          </header>
          {data.upcomingAppointments.length === 0 ? (
            <div className="p-4">
              <EmptyState
                title="Nothing scheduled"
                description="Bookings made through your clinic website will show up here."
              />
            </div>
          ) : (
            <ul className="divide-y divide-coax-border">
              {data.upcomingAppointments.slice(0, 6).map((appt) => (
                <li
                  key={appt.id}
                  className="flex items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-coax-text">
                      {relationName(appt.patients, "Patient")}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-coax-muted">
                      {relationName(appt.treatments, "Treatment")}
                      <span className="mx-1.5 text-coax-muted">·</span>
                      {dentistOf(appt)}
                      <span className="mx-1.5 text-coax-muted">·</span>
                      {new Date(appt.starts_at).toLocaleString(undefined, {
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  </div>
                  <StatusBadge
                    label={appointmentStatusLabel(appt.status)}
                    tone={appointmentStatusTone(appt.status)}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-lg border border-coax-border bg-coax-surface">
          <header className="border-b border-coax-border px-4 py-3">
            <h2 className="text-sm font-semibold text-coax-text">
              Recent activity
            </h2>
          </header>
          {data.activityFeed.length === 0 ? (
            <div className="p-4">
              <EmptyState
                title="No activity yet"
                description="Patient, appointment and staff actions are logged here automatically."
              />
            </div>
          ) : (
            <ul className="divide-y divide-coax-border">
              {data.activityFeed.slice(0, 6).map((item) => (
                <li key={item.id} className="px-4 py-2.5">
                  <p className="text-sm text-coax-text">{item.summary}</p>
                  <p className="mt-0.5 text-xs text-coax-subtle">
                    {new Date(item.created_at).toLocaleString(undefined, {
                      day: "numeric",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
