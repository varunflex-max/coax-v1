"use client";

import * as React from "react";
import Link from "next/link";
import { useClinicAdminContext } from "@/components/layouts/AdminShell";
import { Button } from "@/components/ui/Button";
import { AnimatedNumber, MotionProgressBar } from "@/components/ui/Motion";
import { Alert, EmptyState, Skeleton, StatusBadge } from "@/components/ui/Primitives";
import {
  appointmentStatusLabel,
  appointmentStatusTone,
  relationName,
} from "@/lib/appointments/status-display";
import { hasClinicPermission } from "@/lib/auth/roles";
import { unwrapRelation } from "@/lib/supabase/relations";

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
  const membership = unwrapRelation(appt.clinic_memberships);
  return relationName(membership?.profiles, "Unassigned");
}

function MetricCard({
  label,
  value,
  hint,
  icon,
  tone = "primary",
  delayClass = "",
}: {
  label: string;
  value: number;
  hint: string;
  icon: React.ReactNode;
  tone?: "primary" | "info" | "success" | "warning";
  delayClass?: string;
}) {
  const iconTone = {
    primary: "bg-coax-primary-tint text-coax-primary border border-coax-border",
    info: "bg-coax-surface-muted text-coax-text border border-coax-border",
    success: "bg-coax-surface-muted text-coax-text border border-coax-border",
    warning: "bg-coax-primary-tint text-coax-primary border border-coax-border",
  }[tone];

  return (
    <div
      className={`coax-layer-card coax-glass-card coax-card-interactive rounded-2xl border p-5 sm:p-6 ${delayClass}`}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-coax-subtle">
          {label}
        </p>
        <span
          aria-hidden="true"
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${iconTone}`}
        >
          {icon}
        </span>
      </div>
      <p className="font-display mt-3.5 text-4xl font-medium tracking-[-0.03em] text-coax-text">
        <AnimatedNumber value={value} />
      </p>
      <p className="mt-1 text-xs text-coax-muted">{hint}</p>
    </div>
  );
}

export default function ClinicDashboardPage() {
  const { clinic, activeRoles, userEmail } = useClinicAdminContext();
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
      <div role="status" aria-label="Loading dashboard" className="space-y-5">
        <Skeleton className="h-28 w-full rounded-3xl" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Skeleton className="h-32 w-full rounded-2xl" />
          <Skeleton className="h-32 w-full rounded-2xl" />
          <Skeleton className="h-32 w-full rounded-2xl" />
          <Skeleton className="h-32 w-full rounded-2xl" />
        </div>
        <div className="grid gap-5 lg:grid-cols-2">
          <Skeleton className="h-72 w-full rounded-2xl" />
          <Skeleton className="h-72 w-full rounded-2xl" />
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
  const confirmed = data.upcomingAppointments.filter(
    (a) => a.status === "confirmed",
  );
  const checkedIn = data.upcomingAppointments.filter(
    (a) => a.status === "checked_in",
  );
  const completed = data.upcomingAppointments.filter(
    (a) => a.status === "completed",
  );

  const todayKey = new Date().toDateString();
  const todayAppointments = data.upcomingAppointments.filter(
    (a) => new Date(a.starts_at).toDateString() === todayKey,
  );

  const chartSeries = [
    { label: "Pending", count: pending.length, color: "bg-coax-warning" },
    { label: "Confirmed", count: confirmed.length, color: "bg-coax-secondary" },
    { label: "Checked In", count: checkedIn.length, color: "bg-coax-primary" },
    { label: "Completed", count: completed.length, color: "bg-coax-text" },
  ];
  const maxBar = Math.max(1, ...chartSeries.map((s) => s.count));
  const totalUpcoming = Math.max(1, data.upcomingAppointments.length);
  const firstName = userEmail.split("@")[0]?.split(/[._-]/)[0] ?? "Team";
  const greetingName = firstName.charAt(0).toUpperCase() + firstName.slice(1);

  return (
    <div className="space-y-5">
      {/* Tasky-inspired greeting banner with subtle geometric brand motif */}
      <section className="coax-greeting-pattern coax-layer-panel flex flex-wrap items-center justify-between gap-4 rounded-3xl border p-6">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-coax-primary">
            {new Date().toLocaleDateString(undefined, {
              weekday: "long",
              day: "numeric",
              month: "long",
            })}
            <span className="mx-1.5 text-coax-border-strong">·</span>
            {clinic.timezone}
          </p>
          <h1 className="font-display mt-1 text-2xl font-semibold tracking-[-0.02em] text-coax-text sm:text-[1.85rem]">
            Welcome back, {greetingName}
          </h1>
          <p className="mt-1 text-sm text-coax-muted">
            Daily overview for <span className="font-semibold text-coax-text">{clinic.name}</span>.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`${basePath}/appointments`}
            className="coax-glass-btn inline-flex h-11 items-center justify-center rounded-full bg-coax-primary px-5 text-sm font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_8px_20px_-10px_rgba(16,43,39,0.42)] hover:bg-coax-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary focus-visible:ring-offset-2 sm:h-10"
          >
            Open queue
          </Link>
          {canWriteAppointments && (
            <Button size="md" pill variant="outline" onClick={() => void load()}>
              Refresh
            </Button>
          )}
        </div>
      </section>

      {pending.length > 0 && (
        <section
          aria-labelledby="pending-heading"
          className="animate-coax-fade-up coax-stagger-1 rounded-2xl border border-coax-warning-border bg-coax-warning-bg p-5 shadow-2xs"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2
                id="pending-heading"
                className="text-sm font-semibold text-coax-warning"
              >
                {data.pendingRequestsCount} booking
                {data.pendingRequestsCount === 1 ? "" : "s"} waiting for approval
              </h2>
              <p className="mt-0.5 text-xs text-coax-warning">
                These patients are holding a requested slot until someone
                confirms or declines.
              </p>
            </div>
            <Link
              href={`${basePath}/appointments`}
              className="inline-flex min-h-11 items-center rounded-full border border-coax-warning/25 bg-coax-surface px-3.5 py-1.5 text-xs font-semibold text-coax-warning transition-colors hover:bg-coax-warning-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary sm:min-h-0"
            >
              Review queue →
            </Link>
          </div>
          <ul className="mt-3 divide-y divide-coax-warning-border/80">
            {pending.slice(0, 3).map((appt) => (
              <li
                key={appt.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
              >
                <span className="text-coax-text">
                  <span className="font-semibold">
                    {relationName(appt.patients, "Patient")}
                  </span>
                  <span className="mx-1.5 text-coax-warning">·</span>
                  {relationName(appt.treatments, "Treatment")}
                </span>
                <span className="rounded-full bg-coax-surface/80 px-2.5 py-0.5 tabular-nums text-xs font-medium text-coax-warning">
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

      {/* KPI Bento Row */}
      <section
        aria-label="Clinic totals"
        className={`grid gap-4 sm:grid-cols-2 ${
          canSeeClinical ? "xl:grid-cols-4" : "xl:grid-cols-3"
        }`}
      >
        <MetricCard
          label="Today"
          value={todayAppointments.length}
          hint="Scheduled from now on"
          tone="primary"
          delayClass="coax-stagger-1"
          icon={
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 2" />
            </svg>
          }
        />
        <MetricCard
          label="All appointments"
          value={data.appointmentCount}
          hint="Recorded in this clinic"
          tone="info"
          delayClass="coax-stagger-2"
          icon={
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="4" width="18" height="18" rx="2" />
              <path d="M16 2v4M8 2v4M3 10h18" />
            </svg>
          }
        />
        <MetricCard
          label="Patients"
          value={data.patientCount}
          hint="Active patient records"
          tone="success"
          delayClass="coax-stagger-3"
          icon={
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
            </svg>
          }
        />
        {canSeeClinical && (
          <MetricCard
            label="Clinical visits"
            value={data.clinicalVisitCount ?? 0}
            hint="Visible to your role"
            tone="warning"
            delayClass="coax-stagger-4"
            icon={
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                <path d="M9 12l2 2 4-4" />
              </svg>
            }
          />
        )}
      </section>

      {/* Visual Schedule Overview + Next Up Split */}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)]">
        <section className="coax-glass-panel coax-layer-panel coax-delay-2 overflow-hidden rounded-2xl border">
          <header className="flex items-center justify-between border-b border-coax-border px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold text-coax-text">Next up</h2>
              <p className="text-xs text-coax-subtle">Upcoming appointments timeline</p>
            </div>
            <Link
              href={`${basePath}/appointments`}
              className="inline-flex min-h-11 items-center rounded-full bg-coax-primary-tint px-3 py-1.5 text-xs font-semibold text-coax-primary transition-colors hover:bg-coax-primary-soft/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary sm:min-h-0"
            >
              All appointments
            </Link>
          </header>
          {data.upcomingAppointments.length === 0 ? (
            <div className="p-5">
              <EmptyState
                title="Nothing scheduled"
                description="Bookings made through your clinic website will show up here."
              />
            </div>
          ) : (
            <ul className="divide-y divide-coax-border">
              {data.upcomingAppointments.slice(0, 6).map((appt, idx) => {
                const start = new Date(appt.starts_at);
                return (
                  <li
                    key={appt.id}
                    style={{ animationDelay: `${260 + idx * 65}ms` }}
                    className="coax-layer-row flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-coax-bg/60"
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      <div className="flex w-16 shrink-0 flex-col items-center rounded-xl border border-coax-border bg-coax-bg py-1.5 text-center">
                        <span className="text-[10px] font-semibold uppercase text-coax-subtle">
                          {start.toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                        </span>
                        <span className="text-xs font-bold tabular-nums text-coax-text">
                          {start.toLocaleTimeString(undefined, {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-coax-text">
                          {relationName(appt.patients, "Patient")}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-coax-muted">
                          {relationName(appt.treatments, "Treatment")}
                          <span className="mx-1.5 text-coax-border-strong">·</span>
                          {dentistOf(appt)}
                        </p>
                      </div>
                    </div>
                    <StatusBadge
                      label={appointmentStatusLabel(appt.status)}
                      tone={appointmentStatusTone(appt.status)}
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Queue Status Breakdown Bar Chart (GPU-animated pure CSS bars) */}
        <section className="flex flex-col rounded-2xl border border-coax-border bg-coax-surface p-5 shadow-[var(--coax-shadow-card)]">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-coax-text">Queue mix</h2>
              <p className="text-xs text-coax-subtle">Upcoming appointments by status</p>
            </div>
            <span className="rounded-full bg-coax-surface-muted px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-coax-muted">
              {data.upcomingAppointments.length} total
            </span>
          </div>

          <div
            aria-label="Appointment status distribution chart"
            className="mt-6 grid h-36 flex-1 grid-cols-4 items-end gap-3 border-b border-coax-border pb-3"
          >
            {chartSeries.map((bar, idx) => {
              const heightPct = bar.count === 0 ? 6 : Math.max(14, (bar.count / maxBar) * 100);
              return (
                <div key={bar.label} className="flex h-full flex-col items-center justify-end gap-1.5">
                  <span className="text-xs font-bold tabular-nums text-coax-text">
                    {bar.count}
                  </span>
                  <div
                    className={`animate-coax-bar-grow w-full max-w-[2.75rem] rounded-t-xl ${bar.color} ${
                      bar.count === 0 ? "opacity-20" : "opacity-90"
                    }`}
                    style={{
                      height: `${heightPct}%`,
                      animationDelay: `${idx * 60}ms`,
                    }}
                  />
                </div>
              );
            })}
          </div>
          <div className="mt-2 grid grid-cols-4 gap-3 text-center">
            {chartSeries.map((bar) => (
              <span key={bar.label} className="truncate text-[11px] font-medium text-coax-muted">
                {bar.label}
              </span>
            ))}
          </div>

          <div className="mt-5 space-y-2.5 border-t border-coax-border pt-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-coax-muted">Confirmed or checked in</span>
              <span className="font-semibold tabular-nums text-coax-text">
                {Math.round(((confirmed.length + checkedIn.length) / totalUpcoming) * 100)}%
              </span>
            </div>
            <MotionProgressBar
              percent={
                data.upcomingAppointments.length === 0
                  ? 0
                  : ((confirmed.length + checkedIn.length) / totalUpcoming) * 100
              }
              tone="primary"
              label="Confirmed or checked-in ratio"
            />
          </div>
        </section>
      </div>

      {/* Recent Activity Timeline */}
      <section className="rounded-2xl border border-coax-border bg-coax-surface shadow-[var(--coax-shadow-card)]">
        <header className="border-b border-coax-border px-5 py-4">
          <h2 className="text-sm font-semibold text-coax-text">
            Recent activity
          </h2>
        </header>
        {data.activityFeed.length === 0 ? (
          <div className="p-5">
            <EmptyState
              title="No activity yet"
              description="Patient, appointment and staff actions are logged here automatically."
            />
          </div>
        ) : (
          <ul className="divide-y divide-coax-border">
            {data.activityFeed.slice(0, 6).map((item) => (
              <li
                key={item.id}
                className="flex items-start gap-3 px-5 py-3 transition-colors hover:bg-coax-bg/50"
              >
                <span
                  aria-hidden="true"
                  className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-coax-primary/70 ring-4 ring-coax-primary-tint"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-coax-text">{item.summary}</p>
                  <p className="mt-0.5 text-xs text-coax-subtle">
                    {new Date(item.created_at).toLocaleString(undefined, {
                      day: "numeric",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
