"use client";

import * as React from "react";
import { useClinicAdminContext } from "@/components/layouts/AdminShell";
import { useOfflineContext } from "@/components/offline/OfflineProvider";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/FormControls";
import { Alert, Card, EmptyState, StatusBadge } from "@/components/ui/Primitives";
import { hasClinicPermission } from "@/lib/auth/roles";

interface AppointmentRow {
  id: string;
  booking_type: string;
  starts_at: string;
  status: string;
  dentist_membership_id: string | null;
  patients?: { full_name?: string } | { full_name?: string }[];
  treatments?: { name?: string } | { name?: string }[];
  clinic_memberships?:
    | { id?: string; profiles?: { full_name?: string } | { full_name?: string }[] }
    | { id?: string; profiles?: { full_name?: string } | { full_name?: string }[] }[];
}

interface DentistOption {
  id: string;
  profiles?: { full_name?: string } | { full_name?: string }[];
}

export default function AdminAppointmentsPage() {
  const { clinic, activeRoles } = useClinicAdminContext();
  const { networkStatus, saveScheduleSnapshot, getScheduleSnapshot } =
    useOfflineContext();
  const canWrite = hasClinicPermission(activeRoles, "appointments:write");

  const [appointments, setAppointments] = React.useState<AppointmentRow[]>([]);
  const [dentists, setDentists] = React.useState<DentistOption[]>([]);
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [assignDentist, setAssignDentist] = React.useState<Record<string, string>>({});
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [cachedNotice, setCachedNotice] = React.useState<string | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const todayYmd = React.useMemo(() => new Date().toISOString().slice(0, 10), []);

  const loadAppointments = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    setCachedNotice(null);
    try {
      const res = await fetch(`/api/clinics/${clinic.id}/appointments`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!json.ok) {
        setError(json.error?.message ?? "Unable to load appointments.");
        return;
      }
      const rows = (json.data.appointments ?? []) as AppointmentRow[];
      setAppointments(rows);
      setDentists(json.data.dentists ?? []);

      const snapshotItems = rows.map((a) => {
        const patient = Array.isArray(a.patients) ? a.patients[0] : a.patients;
        const treatment = Array.isArray(a.treatments)
          ? a.treatments[0]
          : a.treatments;
        const membership = Array.isArray(a.clinic_memberships)
          ? a.clinic_memberships[0]
          : a.clinic_memberships;
        const dentistProfile = membership?.profiles
          ? Array.isArray(membership.profiles)
            ? membership.profiles[0]
            : membership.profiles
          : undefined;
        return {
          id: a.id,
          starts_at: a.starts_at,
          status: a.status,
          booking_type: a.booking_type,
          patientName: patient?.full_name ?? "Patient",
          dentistName: dentistProfile?.full_name ?? "Unassigned",
          treatmentName: treatment?.name ?? "Treatment",
        };
      });
      await saveScheduleSnapshot(todayYmd, snapshotItems);
    } catch {
      const cached = await getScheduleSnapshot(todayYmd);
      if (cached) {
        setAppointments(
          cached.appointments.map((item) => ({
            id: item.id,
            booking_type: item.booking_type ?? "instant",
            starts_at: item.starts_at,
            status: item.status,
            dentist_membership_id: null,
            patients: { full_name: item.patientName },
            treatments: { name: item.treatmentName },
            clinic_memberships: { profiles: { full_name: item.dentistName } },
          })),
        );
        setCachedNotice(
          `Showing cached schedule snapshot from ${new Date(cached.lastSyncedAt).toLocaleString()}. Appointment status changes are unavailable while offline.`,
        );
      } else {
        setError("Unable to load appointments while offline (no cached snapshot).");
      }
    } finally {
      setLoading(false);
    }
  }, [clinic.id, todayYmd, saveScheduleSnapshot, getScheduleSnapshot]);

  React.useEffect(() => {
    void loadAppointments();
  }, [loadAppointments]);

  const filtered = appointments.filter(
    (a) => statusFilter === "all" || a.status === statusFilter,
  );

  async function updateStatus(
    appointmentId: string,
    status: "confirmed" | "checked_in" | "completed" | "cancelled",
  ) {
    if (networkStatus === "offline") {
      setError("Appointment status changes are unavailable while offline.");
      return;
    }
    setError(null);
    setBusyId(appointmentId);
    try {
      const res = await fetch(
        `/api/clinics/${clinic.id}/appointments/${appointmentId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status,
            ...(status === "confirmed" && assignDentist[appointmentId]
              ? { dentistMembershipId: assignDentist[appointmentId] }
              : {}),
          }),
        },
      );
      const json = await res.json();
      if (!json.ok) {
        setError(json.error?.message ?? "Unable to update appointment.");
        return;
      }
      await loadAppointments();
    } catch {
      setError("Network error while updating appointment. Please try again.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Appointments &amp; Booking Queue
          </h1>
          <p className="text-sm text-slate-600">
            Review approval-based requests, assign dentists, and track visit
            statuses.
          </p>
        </div>
        <div className="w-52">
          <Select
            id="appt-filter"
            label="Filter Status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            options={[
              { value: "all", label: "All Statuses" },
              { value: "requested", label: "Requested" },
              { value: "confirmed", label: "Confirmed" },
              { value: "checked_in", label: "Checked In" },
              { value: "completed", label: "Completed" },
              { value: "cancelled", label: "Cancelled" },
            ]}
          />
        </div>
      </div>

      {cachedNotice && <Alert tone="warning">{cachedNotice}</Alert>}
      {error && <Alert tone="danger">{error}</Alert>}

      <Card title="Clinic Appointments">
        {loading ? (
          <p className="text-sm text-slate-500">Loading appointments…</p>
        ) : filtered.length === 0 ? (
          <EmptyState
            title="No appointments found"
            description="No clinic appointments match this filter."
          />
        ) : (
          <div className="divide-y divide-slate-200">
            {filtered.map((appt) => {
              const patient = Array.isArray(appt.patients)
                ? appt.patients[0]
                : appt.patients;
              const treatment = Array.isArray(appt.treatments)
                ? appt.treatments[0]
                : appt.treatments;
              const membership = Array.isArray(appt.clinic_memberships)
                ? appt.clinic_memberships[0]
                : appt.clinic_memberships;
              const dentistProfile = Array.isArray(membership?.profiles)
                ? membership?.profiles[0]
                : membership?.profiles;

              return (
                <div
                  key={appt.id}
                  className="flex flex-wrap items-center justify-between gap-4 py-3.5"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900">
                        {patient?.full_name ?? "Patient"}
                      </span>
                      <StatusBadge
                        label={appt.booking_type}
                        tone={appt.booking_type === "instant" ? "info" : "warning"}
                      />
                      <StatusBadge
                        label={appt.status}
                        tone={
                          appt.status === "confirmed" || appt.status === "completed"
                            ? "success"
                            : appt.status === "requested"
                              ? "warning"
                              : appt.status === "cancelled"
                                ? "danger"
                                : "info"
                        }
                      />
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      {treatment?.name ?? "Treatment"} ·{" "}
                      {new Date(appt.starts_at).toLocaleString()} ·{" "}
                      {dentistProfile?.full_name ?? "Unassigned"}
                    </p>
                  </div>

                  {canWrite && (
                    <div className="flex flex-wrap items-center gap-2">
                      {appt.status === "requested" && dentists.length > 0 && (
                        <select
                          aria-label={`Assign dentist for ${patient?.full_name ?? "patient"}`}
                          value={assignDentist[appt.id] ?? dentists[0]!.id}
                          onChange={(e) =>
                            setAssignDentist((prev) => ({
                              ...prev,
                              [appt.id]: e.target.value,
                            }))
                          }
                          className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs"
                        >
                          {dentists.map((d) => {
                            const p = Array.isArray(d.profiles)
                              ? d.profiles[0]
                              : d.profiles;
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
                          disabled={busyId === appt.id || networkStatus === "offline"}
                          onClick={() => updateStatus(appt.id, "confirmed")}
                        >
                          Confirm
                        </Button>
                      )}
                      {appt.status === "confirmed" && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyId === appt.id || networkStatus === "offline"}
                          onClick={() => updateStatus(appt.id, "checked_in")}
                        >
                          Check In
                        </Button>
                      )}
                      {appt.status === "checked_in" && (
                        <Button
                          size="sm"
                          disabled={busyId === appt.id || networkStatus === "offline"}
                          onClick={() => updateStatus(appt.id, "completed")}
                        >
                          Complete
                        </Button>
                      )}
                      {appt.status !== "cancelled" &&
                        appt.status !== "completed" && (
                          <Button
                            size="sm"
                            variant="danger"
                            disabled={busyId === appt.id || networkStatus === "offline"}
                            onClick={() => updateStatus(appt.id, "cancelled")}
                          >
                            Cancel
                          </Button>
                        )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
