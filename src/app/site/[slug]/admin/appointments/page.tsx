"use client";

import * as React from "react";
import { useClinicAdminContext } from "@/components/layouts/AdminShell";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Select, Input } from "@/components/ui/FormControls";
import { Alert, EmptyState, StatusBadge } from "@/components/ui/Primitives";
import {
  appointmentStatusLabel,
  appointmentStatusTone,
  isOpenAppointmentStatus,
  relationName,
} from "@/lib/appointments/status-display";
import { hasClinicPermission } from "@/lib/auth/roles";
import { unwrapRelation } from "@/lib/supabase/relations";

interface AppointmentRow {
  id: string;
  booking_type: string;
  starts_at: string;
  status: string;
  dentist_membership_id: string | null;
  patients?: { full_name?: string } | { full_name?: string }[];
  treatments?: { name?: string } | { name?: string }[];
  clinic_memberships?:
    | {
        id?: string;
        profiles?: { full_name?: string } | { full_name?: string }[];
      }
    | {
        id?: string;
        profiles?: { full_name?: string } | { full_name?: string }[];
      }[];
}

interface DentistOption {
  id: string;
  profiles?: { full_name?: string } | { full_name?: string }[];
}

interface PaginationInfo {
  limit: number;
  offset: number;
  total: number;
  totalPages: number;
  currentPage: number;
}

type WritableStatus = "confirmed" | "checked_in" | "completed" | "cancelled";

function appointmentPatient(appt: AppointmentRow): string {
  return relationName(appt.patients, "Unnamed patient");
}

function appointmentTreatment(appt: AppointmentRow): string {
  return relationName(appt.treatments, "Treatment");
}

function appointmentDentist(appt: AppointmentRow): string {
  const membership = unwrapRelation(appt.clinic_memberships);
  if (!membership) return "Unassigned";
  const profile = unwrapRelation(membership.profiles);
  return profile?.full_name || "Unassigned";
}

function dayStart(date: Date): number {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
  ).getTime();
}

function dayLabel(date: Date): string {
  const today = dayStart(new Date());
  const target = dayStart(date);
  const dayMs = 24 * 60 * 60 * 1000;
  if (target === today) return "Today";
  if (target === today + dayMs) return "Tomorrow";
  if (target === today - dayMs) return "Yesterday";
  return date.toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "short",
  });
}

function timeLabel(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

interface DayGroup {
  key: string;
  label: string;
  date: Date;
  rows: AppointmentRow[];
}

function groupByDay(rows: AppointmentRow[]): DayGroup[] {
  const groups = new Map<string, DayGroup>();
  for (const row of rows) {
    const date = new Date(row.starts_at);
    const start = dayStart(date);
    const key = String(start);
    const existing = groups.get(key);
    if (existing) {
      existing.rows.push(row);
    } else {
      groups.set(key, { key, label: dayLabel(date), date, rows: [row] });
    }
  }
  return Array.from(groups.values()).sort((a, b) => a.date.getTime() - b.date.getTime());
}

export default function AdminAppointmentsPage() {
  const { clinic, activeRoles } = useClinicAdminContext();
  const canWrite = hasClinicPermission(activeRoles, "appointments:write");

  const [appointments, setAppointments] = React.useState<AppointmentRow[]>([]);
  const [dentists, setDentists] = React.useState<DentistOption[]>([]);
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [assignDentist, setAssignDentist] = React.useState<
    Record<string, string>
  >({});
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [pendingCancel, setPendingCancel] = React.useState<{
    id: string;
    patient: string;
  } | null>(null);
  
  // Pagination state
  const [pagination, setPagination] = React.useState<PaginationInfo>({
    limit: 20,
    offset: 0,
    total: 0,
    totalPages: 0,
    currentPage: 1,
  });

  // Debounce search query and reset to page 1 when search text changes
  const prevSearchRef = React.useRef(searchQuery);
  React.useEffect(() => {
    const timer = setTimeout(() => {
      if (prevSearchRef.current !== searchQuery) {
        prevSearchRef.current = searchQuery;
        setDebouncedSearch(searchQuery);
        setPagination((p) => (p.offset === 0 ? p : { ...p, offset: 0, currentPage: 1 }));
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const loadAppointments = React.useCallback(async (opts?: { preserveNotice?: boolean }) => {
    setLoading(true);
    setError(null);
    if (!opts?.preserveNotice) setNotice(null);
    try {
      const params = new URLSearchParams();
      params.set("limit", String(pagination.limit));
      params.set("offset", String(pagination.offset));
      if (statusFilter !== "all") {
        params.set("status", statusFilter);
      }
      if (debouncedSearch) {
        params.set("q", debouncedSearch);
      }
      
      const res = await fetch(`/api/clinics/${clinic.id}/appointments?${params}`, {
        cache: "no-store",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setError(json?.error?.message ?? "Unable to load appointments.");
        return;
      }
      // The API returns { data: { appointments: { data, pagination }, dentists } }
      const apiData = json.data.appointments;
      const rows = (apiData?.data ?? []) as AppointmentRow[];
      setAppointments(rows);
      setDentists(json.data.dentists ?? []);
      if (apiData?.pagination) {
        setPagination((prev) => ({
          ...prev,
          total: apiData.pagination.total,
          totalPages: apiData.pagination.totalPages,
          currentPage: apiData.pagination.currentPage,
        }));
      }
    } catch {
      setError("Unable to load appointments.");
    } finally {
      setLoading(false);
    }
  }, [clinic.id, pagination.limit, pagination.offset, statusFilter, debouncedSearch]);

  React.useEffect(() => {
    void loadAppointments();
  }, [loadAppointments]);

  const filtered = React.useMemo(
    () =>
      appointments.filter(
        (a) => statusFilter === "all" || a.status === statusFilter,
      ),
    [appointments, statusFilter],
  );

  const grouped = React.useMemo(() => groupByDay(filtered), [filtered]);
  const pendingCount = appointments.filter(
    (a) => a.status === "requested",
  ).length;

  async function updateStatus(appointmentId: string, status: WritableStatus) {
    setError(null);
    setNotice(null);
    setBusyId(appointmentId);
    try {
      const res = await fetch(
        `/api/clinics/${clinic.id}/appointments/${appointmentId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status,
            // The <select> displays the first dentist by default, but that
            // choice only lands in state after an onChange. Fall back to the
            // displayed dentist so approving actually assigns one.
            ...(status === "confirmed" &&
            (assignDentist[appointmentId] ?? dentists[0]?.id)
              ? {
                  dentistMembershipId:
                    assignDentist[appointmentId] ?? dentists[0]?.id,
                }
              : {}),
          }),
        },
      );
      const json = await res.json();
      if (!json.ok) {
        setError(json.error?.message ?? "Unable to update this appointment.");
        return;
      }
      setNotice(
        status === "cancelled"
          ? "Appointment cancelled."
          : `Appointment marked ${appointmentStatusLabel(status).toLowerCase()}.`,
      );
      await loadAppointments({ preserveNotice: true });
    } catch {
      setError("Network error while updating the appointment. Try again.");
    } finally {
      setBusyId(null);
    }
  }

  function actionsFor(appt: AppointmentRow, patient: string) {
    if (!canWrite) return null;
    const disabled = busyId === appt.id;
    return (
      <div className="flex flex-wrap items-center gap-2">
        {appt.status === "requested" && dentists.length > 0 && (
          <label className="sr-only" htmlFor={`dentist-${appt.id}`}>
            Assign a dentist for {patient}
          </label>
        )}
        {appt.status === "requested" && dentists.length > 0 && (
          <select
            id={`dentist-${appt.id}`}
            value={assignDentist[appt.id] ?? dentists[0]?.id ?? ""}
            onChange={(e) =>
              setAssignDentist((prev) => ({
                ...prev,
                [appt.id]: e.target.value,
              }))
            }
            className="min-h-11 rounded-xl border border-coax-border-input bg-coax-surface px-2.5 text-base text-coax-text focus:outline-none focus:ring-2 focus:ring-coax-primary sm:min-h-0 sm:h-9 sm:text-xs"
          >
            {dentists.map((d) => {
              const p = unwrapRelation(d.profiles);
              return (
                <option key={d.id} value={d.id}>
                  {p?.full_name || "Dentist"}
                </option>
              );
            })}
          </select>
        )}
        {appt.status === "requested" && (
          <Button
            size="sm"
            disabled={disabled}
            onClick={() => updateStatus(appt.id, "confirmed")}
          >
            Approve
          </Button>
        )}
        {appt.status === "confirmed" && (
          <Button
            size="sm"
            variant="outline"
            disabled={disabled}
            onClick={() => updateStatus(appt.id, "checked_in")}
          >
            Check in
          </Button>
        )}
        {appt.status === "checked_in" && (
          <Button
            size="sm"
            disabled={disabled}
            onClick={() => updateStatus(appt.id, "completed")}
          >
            Complete
          </Button>
        )}
        {isOpenAppointmentStatus(appt.status) && (
          <Button
            size="sm"
            variant="ghost"
            className="text-coax-danger hover:bg-coax-danger-bg hover:text-coax-danger"
            disabled={disabled}
            onClick={() => setPendingCancel({ id: appt.id, patient })}
          >
            Cancel
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-balance text-xl font-semibold tracking-[-0.02em] text-coax-text sm:text-2xl">Appointments</h1>
          <p className="mt-0.5 text-sm text-coax-muted">
            {pendingCount > 0
              ? `${pendingCount} request${pendingCount === 1 ? "" : "s"} waiting for approval.`
              : "No requests waiting for approval."}
          </p>
        </div>
        <div className="flex w-full flex-wrap items-end gap-3 sm:w-auto">
          <div className="w-full sm:w-52">
            <Select
              id="appt-filter"
              label="Status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPagination((prev) =>
                  prev.offset === 0 ? prev : { ...prev, offset: 0, currentPage: 1 },
                );
              }}
              options={[
                { value: "all", label: "All statuses" },
                { value: "requested", label: "Awaiting approval" },
                { value: "confirmed", label: "Confirmed" },
                { value: "checked_in", label: "Checked in" },
                { value: "completed", label: "Completed" },
                { value: "cancelled", label: "Cancelled" },
                { value: "no_show", label: "No show" },
                { value: "rescheduled", label: "Rescheduled" },
              ]}
            />
          </div>
          <div className="w-full sm:w-64">
            <Input
              id="appt-search"
              label="Search"
              placeholder="Patient, treatment…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full"
            />
          </div>
        </div>
      </div>

      {/* Pagination controls */}
      {pagination.totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm tabular-nums text-coax-muted">
            Showing {((pagination.currentPage - 1) * pagination.limit) + 1}–{Math.min(pagination.currentPage * pagination.limit, pagination.total)} of {pagination.total} appointments
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={pagination.currentPage === 1}
              onClick={() => setPagination((prev) => ({ ...prev, offset: prev.offset - prev.limit, currentPage: prev.currentPage - 1 }))}
            >
              Previous
            </Button>
            <span className="text-sm tabular-nums text-coax-text">
              Page {pagination.currentPage} of {pagination.totalPages}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={pagination.currentPage === pagination.totalPages}
              onClick={() => setPagination((prev) => ({ ...prev, offset: prev.offset + prev.limit, currentPage: prev.currentPage + 1 }))}
            >
              Next
            </Button>
          </div>
        </div>
      )}

      {notice && <Alert tone="success">{notice}</Alert>}
      {error && (
        <Alert tone="danger">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{error}</span>
            <Button size="sm" variant="outline" onClick={() => void loadAppointments()}>
              Retry
            </Button>
          </div>
        </Alert>
      )}

      {loading ? (
        <div className="space-y-2" role="status" aria-label="Loading appointments">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="coax-skeleton h-16 rounded-xl border border-coax-border" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No appointments match this view"
          description="New website bookings appear here as requests. Clear the status filter or search to see everything."
          action={
            statusFilter !== "all" || searchQuery.trim() !== "" ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setStatusFilter("all");
                  setSearchQuery("");
                  setDebouncedSearch("");
                  setPagination((prev) =>
                    prev.offset === 0 ? prev : { ...prev, offset: 0, currentPage: 1 },
                  );
                }}
              >
                Clear filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-6">
          {grouped.map((group) => (
            <section key={group.key} aria-label={group.label}>
              <div className="mb-2 flex items-baseline justify-between">
                <h2 className="text-sm font-semibold text-coax-text">
                  {group.label}
                  <span className="ml-2 font-normal text-coax-subtle">
                    {group.date.toLocaleDateString(undefined, {
                      day: "numeric",
                      month: "long",
                      year: "numeric",
                    })}
                  </span>
                </h2>
                <span className="text-xs tabular-nums text-coax-subtle">
                  {group.rows.length} appointment
                  {group.rows.length === 1 ? "" : "s"}
                </span>
              </div>

              <div className="overflow-x-auto rounded-xl border border-coax-border bg-coax-surface">
                {/* Desktop: a real table so staff can scan a working day. */}
                <table className="hidden w-full border-collapse text-sm md:table">
                  <thead>
                    <tr className="border-b border-coax-border bg-coax-bg text-left text-xs font-medium uppercase tracking-wide text-coax-subtle">
                      <th className="w-24 px-4 py-2.5">Time</th>
                      <th className="px-4 py-2.5">Patient</th>
                      <th className="px-4 py-2.5">Treatment</th>
                      <th className="px-4 py-2.5">Dentist</th>
                      <th className="w-36 px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-coax-border">
                    {group.rows.map((appt) => {
                      const patient = appointmentPatient(appt);
                      return (
                        <tr key={appt.id} className="align-middle">
                          <td className="whitespace-nowrap px-4 py-3 font-medium tabular-nums text-coax-text">
                            {timeLabel(appt.starts_at)}
                          </td>
                          <td className="px-4 py-3 text-coax-text">{patient}</td>
                          <td className="px-4 py-3 text-coax-muted">
                            {appointmentTreatment(appt)}
                          </td>
                          <td className="px-4 py-3 text-coax-muted">
                            {appointmentDentist(appt)}
                          </td>
                          <td className="px-4 py-3">
                            <StatusBadge
                              label={appointmentStatusLabel(appt.status)}
                              tone={appointmentStatusTone(appt.status)}
                            />
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex justify-end">
                              {actionsFor(appt, patient)}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>

                {/* Mobile: stacked rows keep every field readable without hiding actions. */}
                <ul className="divide-y divide-coax-border md:hidden">
                  {group.rows.map((appt) => {
                    const patient = appointmentPatient(appt);
                    return (
                      <li key={appt.id} className="px-4 py-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-coax-text">
                              <span className="shrink-0 tabular-nums">
                                {timeLabel(appt.starts_at)}
                              </span>
                              <span className="shrink-0 text-coax-muted">·</span>
                              <span className="truncate">{patient}</span>
                            </p>
                            <p className="mt-0.5 text-xs text-coax-muted">
                              {appointmentTreatment(appt)} ·{" "}
                              {appointmentDentist(appt)}
                            </p>
                          </div>
                          <StatusBadge
                            label={appointmentStatusLabel(appt.status)}
                            tone={appointmentStatusTone(appt.status)}
                          />
                        </div>
                        <div className="mt-2.5">{actionsFor(appt, patient)}</div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </section>
          ))}

          {pagination.totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <p className="text-sm tabular-nums text-coax-muted">
                Showing {((pagination.currentPage - 1) * pagination.limit) + 1}–{Math.min(pagination.currentPage * pagination.limit, pagination.total)} of {pagination.total} appointments
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pagination.currentPage === 1}
                  onClick={() => setPagination((prev) => ({ ...prev, offset: prev.offset - prev.limit, currentPage: prev.currentPage - 1 }))}
                >
                  Previous
                </Button>
                <span className="text-sm tabular-nums text-coax-text">
                  Page {pagination.currentPage} of {pagination.totalPages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pagination.currentPage === pagination.totalPages}
                  onClick={() => setPagination((prev) => ({ ...prev, offset: prev.offset + prev.limit, currentPage: prev.currentPage + 1 }))}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={pendingCancel !== null}
        title="Cancel this appointment?"
        description={
          pendingCancel
            ? `Cancelling removes ${pendingCancel.patient}’s booked slot. The patient is not notified automatically, so you may need to call them.`
            : ""
        }
        confirmLabel="Cancel appointment"
        confirmVariant="danger"
        onCancel={() => setPendingCancel(null)}
        onConfirm={() => {
          if (!pendingCancel) return;
          const { id } = pendingCancel;
          setPendingCancel(null);
          void updateStatus(id, "cancelled");
        }}
      />
    </div>
  );
}