"use client";

import * as React from "react";
import { useClinicAdminContext } from "@/components/layouts/AdminShell";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Input, Select } from "@/components/ui/FormControls";
import { Alert, Card, EmptyState, Skeleton, StatusBadge } from "@/components/ui/Primitives";
import { hasClinicPermission } from "@/lib/auth/roles";
import { unwrapRelation } from "@/lib/supabase/relations";

interface ScheduleRequestRow {
  id: string;
  // Mirrors the leave_request_type enum (migration 0001); there is no
  // "holiday" value in the database, so it must not appear here.
  request_type: "leave" | "schedule_change";
  starts_at: string;
  ends_at: string;
  reason: string | null;
  status: "pending" | "approved" | "rejected";
  clinic_memberships?:
    | { profiles?: { full_name?: string } | { full_name?: string }[] }
    | { profiles?: { full_name?: string } | { full_name?: string }[] }[];
}

interface DentistScheduleRow {
  id: string;
  dentist_membership_id?: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  is_active: boolean;
  clinic_memberships?:
    | { profiles?: { full_name?: string } | { full_name?: string }[] }
    | { profiles?: { full_name?: string } | { full_name?: string }[] }[];
}

interface DentistRow {
  id: string;
  roles: string[];
  profiles?:
    | { full_name?: string }
    | { full_name?: string }[];
}

interface ScheduleDraftEntry {
  dayOfWeek: number;
  isActive: boolean;
  startTime: string;
  endTime: string;
}

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const DEFAULT_START = "09:00";
const DEFAULT_END = "17:00";

function buildScheduleDraft(
  membershipId: string,
  schedules: DentistScheduleRow[],
): ScheduleDraftEntry[] {
  return Array.from({ length: 7 }, (_, dayOfWeek) => {
    const existing = schedules.find(
      (row) =>
        row.dentist_membership_id === membershipId &&
        row.day_of_week === dayOfWeek,
    );
    if (existing) {
      return {
        dayOfWeek,
        isActive: existing.is_active,
        startTime: existing.start_time.slice(0, 5),
        endTime: existing.end_time.slice(0, 5),
      };
    }
    return {
      dayOfWeek,
      isActive: dayOfWeek >= 1 && dayOfWeek <= 5,
      startTime: DEFAULT_START,
      endTime: DEFAULT_END,
    };
  });
}

const REQUEST_TYPE_LABEL: Record<ScheduleRequestRow["request_type"], string> = {
  leave: "Leave",
  schedule_change: "Schedule change",
};

const REQUEST_STATUS_LABEL: Record<ScheduleRequestRow["status"], string> = {
  pending: "Pending review",
  approved: "Approved",
  rejected: "Rejected",
};

export default function AdminSchedulesPage() {
  const { clinic, activeRoles } = useClinicAdminContext();
  const canApprove = hasClinicPermission(activeRoles, "schedule:manage");
  const canRequest =
    hasClinicPermission(activeRoles, "schedule:request_leave") || canApprove;

  const [schedules, setSchedules] = React.useState<DentistScheduleRow[]>([]);
  const [requests, setRequests] = React.useState<ScheduleRequestRow[]>([]);
  const [dentists, setDentists] = React.useState<DentistRow[]>([]);
  const [selectedDentistId, setSelectedDentistId] = React.useState("");
  const [scheduleDraft, setScheduleDraft] = React.useState<
    ScheduleDraftEntry[]
  >(() => buildScheduleDraft("", []));
  const [savingSchedule, setSavingSchedule] = React.useState(false);
  const [scheduleNotice, setScheduleNotice] = React.useState<string | null>(
    null,
  );
  const [requestType, setRequestType] = React.useState<
    "leave" | "schedule_change"
  >("leave");
  const [startDate, setStartDate] = React.useState("");
  const [endDate, setEndDate] = React.useState("");
  const [reason, setReason] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [pendingReject, setPendingReject] =
    React.useState<ScheduleRequestRow | null>(null);

  const loadSchedules = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/clinics/${clinic.id}/schedules`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!json.ok) {
        setError(json.error?.message ?? "Unable to load schedule requests.");
        return;
      }
      setSchedules(json.data.schedules ?? []);
      setRequests(json.data.requests ?? []);
      setDentists(json.data.dentists ?? []);
      const nextSchedules = (json.data.schedules ?? []) as DentistScheduleRow[];
      const nextDentists = (json.data.dentists ?? []) as DentistRow[];
      setSelectedDentistId((current) => {
        const nextId =
          current && nextDentists.some((d) => d.id === current)
            ? current
            : (nextDentists[0]?.id ?? "");
        if (nextId) {
          setScheduleDraft(buildScheduleDraft(nextId, nextSchedules));
        }
        return nextId;
      });
    } catch {
      setError("Unable to load schedule requests.");
    } finally {
      setLoading(false);
    }
  }, [clinic.id]);

  React.useEffect(() => {
    void loadSchedules();
  }, [loadSchedules]);

  function handleSelectDentist(membershipId: string) {
    setSelectedDentistId(membershipId);
    setScheduleNotice(null);
    setScheduleDraft(buildScheduleDraft(membershipId, schedules));
  }

  function updateDraftEntry(
    dayOfWeek: number,
    patch: Partial<Omit<ScheduleDraftEntry, "dayOfWeek">>,
  ) {
    setScheduleDraft((prev) =>
      prev.map((entry) =>
        entry.dayOfWeek === dayOfWeek ? { ...entry, ...patch } : entry,
      ),
    );
  }

  async function handleSaveWorkingHours(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedDentistId) return;
    const invalid = scheduleDraft.find(
      (entry) => entry.isActive && entry.endTime <= entry.startTime,
    );
    if (invalid) {
      setError(
        `${DAY_NAMES[invalid.dayOfWeek]} end time must be after start time.`,
      );
      return;
    }
    setSavingSchedule(true);
    setError(null);
    setScheduleNotice(null);
    try {
      const res = await fetch(`/api/clinics/${clinic.id}/schedules`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dentistMembershipId: selectedDentistId,
          entries: scheduleDraft,
        }),
      });
      const json = await res.json();
      if (!json.ok) {
        setError(json.error?.message ?? "Unable to save working hours.");
        return;
      }
      setScheduleNotice("Working hours saved.");
      await loadSchedules();
    } catch {
      setError("Network error while saving working hours. Please try again.");
    } finally {
      setSavingSchedule(false);
    }
  }

  async function handleSubmitRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!startDate || !endDate) return;
    if (endDate < startDate) {
      setError("The last day must be on or after the first day.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/clinics/${clinic.id}/schedules`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestType,
          // Calendar dates in the clinic's timezone; the server resolves them
          // against clinics.timezone so leave blocks the correct local day.
          startDate,
          endDate,
          reason: reason || undefined,
        }),
      });
      const json = await res.json();
      if (!json.ok) {
        setError(json.error?.message ?? "Unable to submit request.");
        return;
      }
      setReason("");
      setStartDate("");
      setEndDate("");
      await loadSchedules();
    } catch {
      setError("Network error while submitting request. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDecision(
    requestId: string,
    status: "approved" | "rejected",
  ) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/clinics/${clinic.id}/schedules`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId, status }),
      });
      const json = await res.json();
      if (!json.ok) {
        setError(json.error?.message ?? "Unable to update request.");
        return;
      }
      await loadSchedules();
    } catch {
      setError("Network error while updating request. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-balance text-xl font-semibold tracking-[-0.02em] text-coax-text sm:text-2xl">
          Schedules &amp; leave
        </h1>
        <p className="mt-0.5 text-sm text-coax-muted">
          Dentists request leave or a schedule change; whoever manages the
          schedule approves or rejects it.
        </p>
      </div>

      {error && (
        <Alert tone="danger">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{error}</span>
            <Button size="sm" variant="outline" onClick={() => void loadSchedules()}>
              Retry
            </Button>
          </div>
        </Alert>
      )}

      {canRequest && (
        <Card title="Submit Leave or Schedule-Change Request">
          <form onSubmit={handleSubmitRequest} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Select
              id="req-type"
              label="Request Type"
              value={requestType}
              onChange={(e) =>
                setRequestType(
                  e.target.value as "leave" | "schedule_change",
                )
              }
              options={[
                { value: "leave", label: "Leave" },
                { value: "schedule_change", label: "Schedule Change" },
              ]}
            />
            <Input
              id="req-start"
              label="Start Date"
              type="date"
              required
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
            <Input
              id="req-end"
              label="End Date"
              type="date"
              required
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
            <Input
              id="req-reason"
              label="Reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Conference, PTO…"
            />
            <div className="sm:col-span-2 xl:col-span-4">
              <Button type="submit" size="sm" loading={busy}>
                {busy ? "Submitting…" : "Submit Request"}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {canApprove && (
        <Card title="Weekly Working Hours">
          {dentists.length === 0 ? (
            <p className="text-sm text-coax-subtle">
              Add a dentist to the clinic first, then set their working hours
              here so patients can book appointments.
            </p>
          ) : (
            <form onSubmit={handleSaveWorkingHours} className="space-y-4">
              <div className="max-w-sm">
                <Select
                  id="working-hours-dentist"
                  label="Dentist"
                  value={selectedDentistId}
                  onChange={(e) => handleSelectDentist(e.target.value)}
                  options={dentists.map((d) => {
                    const profile = unwrapRelation(d.profiles);
                    return {
                      value: d.id,
                      label: profile?.full_name || "Clinic Dentist",
                    };
                  })}
                />
              </div>
              <div className="space-y-2">
                {scheduleDraft.map((entry) => (
                  <div
                    key={entry.dayOfWeek}
                    className="flex flex-wrap items-center gap-3 rounded-lg border border-coax-border p-2.5 text-sm"
                  >
                    <label className="flex min-h-11 w-28 items-center gap-2 sm:min-h-10">
                      <input
                        type="checkbox"
                        checked={entry.isActive}
                        onChange={(e) =>
                          updateDraftEntry(entry.dayOfWeek, {
                            isActive: e.target.checked,
                          })
                        }
                        className="h-4 w-4 accent-coax-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary focus-visible:ring-offset-1"
                      />
                      <span className="text-label font-medium text-coax-text">
                        {DAY_NAMES[entry.dayOfWeek]}
                      </span>
                    </label>
                    <label className="flex items-center gap-2 text-caption text-coax-muted">
                      From
                      <input
                        type="time"
                        value={entry.startTime}
                        disabled={!entry.isActive}
                        required={entry.isActive}
                        onChange={(e) =>
                          updateDraftEntry(entry.dayOfWeek, {
                            startTime: e.target.value,
                          })
                        }
                        className="min-h-11 rounded-xl border border-coax-border-input bg-coax-surface px-2.5 text-label tabular-nums text-coax-text focus:border-coax-primary focus:outline-none focus:ring-2 focus:ring-coax-primary/20 disabled:opacity-50 sm:min-h-0 sm:h-9"
                      />
                    </label>
                    <label className="flex items-center gap-2 text-caption text-coax-muted">
                      To
                      <input
                        type="time"
                        value={entry.endTime}
                        disabled={!entry.isActive}
                        required={entry.isActive}
                        onChange={(e) =>
                          updateDraftEntry(entry.dayOfWeek, {
                            endTime: e.target.value,
                          })
                        }
                        className="min-h-11 rounded-xl border border-coax-border-input bg-coax-surface px-2.5 text-label tabular-nums text-coax-text focus:border-coax-primary focus:outline-none focus:ring-2 focus:ring-coax-primary/20 disabled:opacity-50 sm:min-h-0 sm:h-9"
                      />
                    </label>
                  </div>
                ))}
              </div>
              {scheduleNotice && (
                <Alert tone="success">{scheduleNotice}</Alert>
              )}
              <Button type="submit" size="sm" loading={savingSchedule}>
                {savingSchedule ? "Saving…" : "Save Working Hours"}
              </Button>
            </form>
          )}
        </Card>
      )}

      <Card title="Dentist Weekly Schedules">
        {loading ? (
          <div role="status" aria-live="polite" className="space-y-2.5">
            <Skeleton className="h-10 w-full rounded-xl" />
            <Skeleton className="h-10 w-full rounded-xl" />
            <span className="sr-only">Loading dentist schedules…</span>
          </div>
        ) : schedules.length === 0 ? (
          <EmptyState
            title="No weekly schedules configured"
            description={
              canApprove
                ? "Set a dentist’s working hours above so patients can book appointments."
                : "Ask a clinic owner or manager to configure weekly working hours."
            }
          />
        ) : (
          <div className="divide-y divide-coax-border">
            {schedules.map((s) => {
              const m = unwrapRelation(s.clinic_memberships);
              const p = unwrapRelation(m?.profiles);
              return (
                <div
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                >
                  <div>
                    <span className="font-medium text-coax-text">
                      {p?.full_name ?? "Dentist"}
                    </span>{" "}
                    · {DAY_NAMES[s.day_of_week] ?? `Day ${s.day_of_week}`} (
                    {s.start_time.slice(0, 5)}–{s.end_time.slice(0, 5)})
                  </div>
                  <StatusBadge
                    label={s.is_active ? "Active" : "Inactive"}
                    tone={s.is_active ? "success" : "neutral"}
                  />
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Card title="Leave & Schedule Change Requests">
        {loading ? (
          <div role="status" aria-live="polite" className="space-y-2.5">
            <Skeleton className="h-12 w-full rounded-xl" />
            <Skeleton className="h-12 w-full rounded-xl" />
            <span className="sr-only">Loading schedule requests…</span>
          </div>
        ) : requests.length === 0 ? (
          <EmptyState
            title="No schedule requests"
            description="Dentist leave and schedule-change requests will appear here."
          />
        ) : (
          <div className="divide-y divide-coax-border">
            {requests.map((req) => {
              const member = unwrapRelation(req.clinic_memberships);
              const profile = unwrapRelation(member?.profiles);

              return (
                <div
                  key={req.id}
                  className="flex flex-wrap items-center justify-between gap-4 py-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-coax-text">
                        {profile?.full_name || "Clinic Dentist"}
                      </span>
                      <StatusBadge
                        label={REQUEST_STATUS_LABEL[req.status] ?? req.status}
                        tone={
                          req.status === "approved"
                            ? "success"
                            : req.status === "rejected"
                              ? "danger"
                              : "warning"
                        }
                      />
                    </div>
                    <p className="mt-0.5 text-xs text-coax-muted">
                      {REQUEST_TYPE_LABEL[req.request_type] ?? req.request_type}
                      <span className="mx-1.5 text-coax-muted">·</span>
                      {new Date(req.starts_at).toLocaleDateString()} to{" "}
                      {new Date(
                        // Stored as an exclusive end boundary at 24:00, so show
                        // the last day the dentist is actually away.
                        new Date(req.ends_at).getTime() - 60_000,
                      ).toLocaleDateString()}
                      {req.reason ? ` — ${req.reason}` : ""}
                    </p>
                  </div>

                  {canApprove && req.status === "pending" && (
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => void handleDecision(req.id, "approved")}
                      >
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={busy}
                        onClick={() => setPendingReject(req)}
                      >
                        Reject
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={pendingReject !== null}
        title="Reject this request?"
        description="Rejecting closes the request. The dentist will not be blocked out for these dates, and cannot reopen the same request."
        confirmLabel="Reject request"
        confirmVariant="danger"
        onCancel={() => setPendingReject(null)}
        onConfirm={() => {
          if (!pendingReject) return;
          const { id } = pendingReject;
          setPendingReject(null);
          void handleDecision(id, "rejected");
        }}
      />
    </div>
  );
}
