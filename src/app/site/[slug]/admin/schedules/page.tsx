"use client";

import * as React from "react";
import { useClinicAdminContext } from "@/components/layouts/AdminShell";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Input, Select } from "@/components/ui/FormControls";
import { Alert, Card, EmptyState, StatusBadge } from "@/components/ui/Primitives";
import { hasClinicPermission } from "@/lib/auth/roles";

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
  day_of_week: number;
  start_time: string;
  end_time: string;
  is_active: boolean;
  clinic_memberships?:
    | { profiles?: { full_name?: string } | { full_name?: string }[] }
    | { profiles?: { full_name?: string } | { full_name?: string }[] }[];
}

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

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
    } catch {
      setError("Unable to load schedule requests.");
    } finally {
      setLoading(false);
    }
  }, [clinic.id]);

  React.useEffect(() => {
    void loadSchedules();
  }, [loadSchedules]);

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
        <h1 className="text-xl font-semibold text-coax-text">
          Schedules &amp; leave
        </h1>
        <p className="mt-0.5 text-sm text-coax-muted">
          Dentists request leave or a schedule change; whoever manages the
          schedule approves or rejects it.
        </p>
      </div>

      {error && <Alert tone="danger">{error}</Alert>}

      {canRequest && (
        <Card title="Submit Leave or Schedule-Change Request">
          <form onSubmit={handleSubmitRequest} className="grid gap-4 sm:grid-cols-4">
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
            <div className="sm:col-span-4">
              <Button type="submit" size="sm" disabled={busy}>
                {busy ? "Submitting…" : "Submit Request"}
              </Button>
            </div>
          </form>
        </Card>
      )}

      <Card title="Dentist Weekly Schedules">
        {loading ? (
          <p className="text-sm text-coax-subtle">Loading dentist schedules…</p>
        ) : schedules.length === 0 ? (
          <EmptyState
            title="No weekly schedules configured"
            description="Dentist working hours will appear here once configured."
          />
        ) : (
          <div className="divide-y divide-coax-border">
            {schedules.map((s) => {
              const m = Array.isArray(s.clinic_memberships)
                ? s.clinic_memberships[0]
                : s.clinic_memberships;
              const p = m?.profiles
                ? Array.isArray(m.profiles)
                  ? m.profiles[0]
                  : m.profiles
                : undefined;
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
          <p className="text-sm text-coax-subtle">Loading schedule requests…</p>
        ) : requests.length === 0 ? (
          <EmptyState
            title="No schedule requests"
            description="Dentist leave and schedule-change requests will appear here."
          />
        ) : (
          <div className="divide-y divide-coax-border">
            {requests.map((req) => {
              const member = Array.isArray(req.clinic_memberships)
                ? req.clinic_memberships[0]
                : req.clinic_memberships;
              const profile = Array.isArray(member?.profiles)
                ? member?.profiles[0]
                : member?.profiles;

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
