"use client";

import * as React from "react";
import {
  StepUpDialog,
  isStepUpRequiredResponse,
} from "@/components/auth/StepUpDialog";
import { useClinicAdminContext } from "@/components/layouts/AdminShell";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Input, Select } from "@/components/ui/FormControls";
import { Alert, Card, EmptyState, Skeleton, StatusBadge } from "@/components/ui/Primitives";
import { CLINIC_ROLES, hasClinicPermission } from "@/lib/auth/roles";
import { unwrapRelation } from "@/lib/supabase/relations";

interface StaffMemberRow {
  id: string;
  roles: string[];
  status: string;
  display_title: string | null;
  profiles?:
    | { full_name?: string; email?: string }
    | { full_name?: string; email?: string }[];
}

interface InviteCodeRow {
  id: string;
  bound_role: string;
  invited_email: string | null;
  expires_at: string;
  used_at: string | null;
  revoked_at: string | null;
}

export default function AdminStaffPage() {
  const { clinic, activeRoles } = useClinicAdminContext();
  const canManage = hasClinicPermission(activeRoles, "staff:manage");

  const [staff, setStaff] = React.useState<StaffMemberRow[]>([]);
  const [codes, setCodes] = React.useState<InviteCodeRow[]>([]);
  const [role, setRole] = React.useState("dentist");
  const [invitedEmail, setInvitedEmail] = React.useState("");
  const [newPlaintextCode, setNewPlaintextCode] = React.useState<string | null>(
    null,
  );
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [pendingRevoke, setPendingRevoke] =
    React.useState<InviteCodeRow | null>(null);
  const [stepUpRetry, setStepUpRetry] = React.useState<
    (() => void) | null
  >(null);

  const loadStaff = React.useCallback(async () => {
    if (!canManage) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/clinics/${clinic.id}/staff`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!json.ok) {
        setError(json.error?.message ?? "Unable to load staff.");
        return;
      }
      setStaff(json.data.staffMembers ?? []);
      setCodes(json.data.inviteCodes ?? []);
    } catch {
      setError("Unable to load staff.");
    } finally {
      setLoading(false);
    }
  }, [clinic.id, canManage]);

  React.useEffect(() => {
    void loadStaff();
  }, [loadStaff]);

  if (!canManage) {
    return (
      <Alert tone="danger" title="Access Denied">
        Only Clinic Owners and Clinic Managers can manage staff and registration
        codes.
      </Alert>
    );
  }

  async function requestGenerateCode() {
    setBusy(true);
    setError(null);
    setNewPlaintextCode(null);
    try {
      const res = await fetch(`/api/clinics/${clinic.id}/staff`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          boundRole: role,
          invitedEmail: invitedEmail.trim() || undefined,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        if (isStepUpRequiredResponse(res.status, json)) {
          setStepUpRetry(() => () => {
            void requestGenerateCode();
          });
          return;
        }
        setError(json?.error?.message ?? "Unable to generate code.");
        return;
      }
      setNewPlaintextCode(json.data.plaintextCode);
      setInvitedEmail("");
      await loadStaff();
    } catch {
      setError("Network error while generating code. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  function handleGenerateCode(e: React.FormEvent) {
    e.preventDefault();
    void requestGenerateCode();
  }

  async function requestRevoke(codeId: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/clinics/${clinic.id}/staff?codeId=${encodeURIComponent(codeId)}`,
        { method: "DELETE" },
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        if (isStepUpRequiredResponse(res.status, json)) {
          setStepUpRetry(() => () => {
            void requestRevoke(codeId);
          });
          return;
        }
        setError(json?.error?.message ?? "Unable to revoke code.");
        return;
      }
      await loadStaff();
    } catch {
      setError("Network error while revoking code. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-balance text-xl font-semibold tracking-[-0.02em] text-coax-text sm:text-2xl">
          Staff &amp; access codes
        </h1>
        <p className="mt-0.5 text-sm text-coax-muted">
          Registration codes are single use, expire after 7 days, and are locked
          to one role. Owner access can never be granted by a code.
        </p>
      </div>

      {error && (
        <Alert tone="danger">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{error}</span>
            <Button size="sm" variant="outline" onClick={() => void loadStaff()}>
              Retry
            </Button>
          </div>
        </Alert>
      )}

      {newPlaintextCode && (
        <Alert tone="success" title="Registration Code Generated">
          Share this single-use code with your staff member (shown once):{" "}
          <code className="break-all select-all rounded bg-coax-surface px-2 py-0.5 font-bold text-coax-primary">
            {newPlaintextCode}
          </code>
        </Alert>
      )}

      <Card title="Generate Role-Bound Registration Code">
        <form onSubmit={handleGenerateCode} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Select
            id="invite-role"
            label="Bound Role"
            value={role}
            onChange={(e) => setRole(e.target.value)}
            options={CLINIC_ROLES.filter((r) => r !== "owner").map((r) => ({
              value: r,
              label: r.charAt(0).toUpperCase() + r.slice(1),
            }))}
          />
          <Input
            id="invite-email"
            label="Staff Email (Optional)"
            type="email"
            value={invitedEmail}
            onChange={(e) => setInvitedEmail(e.target.value)}
            placeholder="staff@clinic.com"
          />
          <div className="flex items-end sm:col-span-2 lg:col-span-1">
            <Button type="submit" className="w-full" loading={busy}>
              {busy ? "Generating…" : "Generate 7-Day Code"}
            </Button>
          </div>
        </form>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Active Clinic Staff">
          {loading ? (
            <div role="status" aria-live="polite" className="space-y-2.5">
              <Skeleton className="h-12 w-full rounded-xl" />
              <Skeleton className="h-12 w-full rounded-xl" />
              <span className="sr-only">Loading staff…</span>
            </div>
          ) : staff.length === 0 ? (
            <EmptyState
              title="No staff members"
              description="Active clinic memberships will appear here."
            />
          ) : (
            <div className="divide-y divide-coax-border">
              {staff.map((member) => {
                const profile = unwrapRelation(member.profiles);
                return (
                  <div
                    key={member.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-coax-text">
                        {profile?.full_name || profile?.email || "Staff Member"}
                      </p>
                      <p className="truncate text-xs text-coax-subtle">{profile?.email}</p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {member.roles.map((r) => (
                        <StatusBadge
                          key={r}
                          label={r.charAt(0).toUpperCase() + r.slice(1)}
                          tone={r === "owner" ? "success" : "info"}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card title="Registration Codes">
          {loading ? (
            <div role="status" aria-live="polite" className="space-y-2.5">
              <Skeleton className="h-12 w-full rounded-xl" />
              <Skeleton className="h-12 w-full rounded-xl" />
              <span className="sr-only">Loading codes…</span>
            </div>
          ) : codes.length === 0 ? (
            <EmptyState
              title="No registration codes"
              description="Generate a 7-day code above to invite clinic staff."
            />
          ) : (
            <div className="divide-y divide-coax-border">
              {codes.map((code) => {
                const status = code.used_at
                  ? "used"
                  : code.revoked_at
                    ? "revoked"
                    : new Date(code.expires_at).getTime() <= Date.now()
                      ? "expired"
                      : "unused";
                return (
                  <div
                    key={code.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-3"
                  >
                    <div>
                      <p className="text-sm font-semibold capitalize text-coax-text">
                        {code.bound_role} code
                      </p>
                      <p className="text-xs text-coax-subtle">
                        {code.invited_email ?? "Any email"} · Expires{" "}
                        {new Date(code.expires_at).toLocaleDateString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge
                        label={
                          {
                            unused: "Active",
                            used: "Used",
                            revoked: "Revoked",
                            expired: "Expired",
                          }[status] ?? status
                        }
                        tone={
                          status === "unused"
                            ? "success"
                            : status === "used"
                              ? "info"
                              : "danger"
                        }
                      />
                      {status === "unused" && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-coax-danger hover:bg-coax-danger-bg hover:text-coax-danger"
                          disabled={busy}
                          onClick={() => setPendingRevoke(code)}
                        >
                          Revoke
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      <ConfirmDialog
        open={pendingRevoke !== null}
        title="Revoke this registration code?"
        description="Anyone you already sent this code to will no longer be able to join the clinic with it. You can generate a new code afterwards."
        confirmLabel="Revoke code"
        confirmVariant="danger"
        onCancel={() => setPendingRevoke(null)}
        onConfirm={() => {
          if (!pendingRevoke) return;
          const { id } = pendingRevoke;
          setPendingRevoke(null);
          void requestRevoke(id);
        }}
      />

      <StepUpDialog
        open={Boolean(stepUpRetry)}
        title="Confirm staff access change"
        description="Creating or revoking staff registration codes requires fresh password re-authentication or AAL2 MFA."
        onCancel={() => setStepUpRetry(null)}
        onVerified={() => {
          const retry = stepUpRetry;
          setStepUpRetry(null);
          retry?.();
        }}
      />
    </div>
  );
}
