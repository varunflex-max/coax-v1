"use client";

import * as React from "react";
import { useClinicAdminContext } from "@/components/layouts/AdminShell";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/FormControls";
import { Alert, Card, EmptyState, StatusBadge } from "@/components/ui/Primitives";
import { CLINIC_ROLES, hasClinicPermission } from "@/lib/auth/roles";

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

  async function handleGenerateCode(e: React.FormEvent) {
    e.preventDefault();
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
      const json = await res.json();
      if (!json.ok) {
        setError(json.error?.message ?? "Unable to generate code.");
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

  async function handleRevoke(codeId: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/clinics/${clinic.id}/staff?codeId=${encodeURIComponent(codeId)}`,
        { method: "DELETE" },
      );
      const json = await res.json();
      if (!json.ok) {
        setError(json.error?.message ?? "Unable to revoke code.");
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
        <h1 className="text-2xl font-bold text-slate-900">
          Dentist &amp; Staff Management
        </h1>
        <p className="text-sm text-slate-600">
          Generate single-use, 7-day expiring registration codes bound to a
          specific clinic role (never Owner).
        </p>
      </div>

      {error && <Alert tone="danger">{error}</Alert>}

      {newPlaintextCode && (
        <Alert tone="success" title="Registration Code Generated">
          Share this single-use code with your staff member (shown once):{" "}
          <code className="rounded bg-white px-2 py-0.5 font-bold text-teal-900">
            {newPlaintextCode}
          </code>
        </Alert>
      )}

      <Card title="Generate Role-Bound Registration Code">
        <form onSubmit={handleGenerateCode} className="grid gap-4 sm:grid-cols-3">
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
          <div className="flex items-end">
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? "Generating…" : "Generate 7-Day Code"}
            </Button>
          </div>
        </form>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Active Clinic Staff">
          {loading ? (
            <p className="text-sm text-slate-500">Loading staff…</p>
          ) : staff.length === 0 ? (
            <EmptyState
              title="No staff members"
              description="Active clinic memberships will appear here."
            />
          ) : (
            <div className="divide-y divide-slate-200">
              {staff.map((member) => {
                const profile = Array.isArray(member.profiles)
                  ? member.profiles[0]
                  : member.profiles;
                return (
                  <div
                    key={member.id}
                    className="flex items-center justify-between py-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {profile?.full_name || profile?.email || "Staff Member"}
                      </p>
                      <p className="text-xs text-slate-500">{profile?.email}</p>
                    </div>
                    <div className="flex gap-1.5">
                      {member.roles.map((r) => (
                        <StatusBadge key={r} label={r} tone="info" />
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
            <p className="text-sm text-slate-500">Loading codes…</p>
          ) : codes.length === 0 ? (
            <EmptyState
              title="No registration codes"
              description="Generate a 7-day code above to invite clinic staff."
            />
          ) : (
            <div className="divide-y divide-slate-200">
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
                      <p className="text-sm font-semibold text-slate-900">
                        Role: {code.bound_role}
                      </p>
                      <p className="text-xs text-slate-500">
                        {code.invited_email ?? "Any email"} · Expires{" "}
                        {new Date(code.expires_at).toLocaleDateString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge
                        label={status}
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
                          disabled={busy}
                          onClick={() => handleRevoke(code.id)}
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
    </div>
  );
}
