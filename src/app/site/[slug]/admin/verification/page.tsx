"use client";

import * as React from "react";
import { useClinicAdminContext } from "@/components/layouts/AdminShell";
import { Button } from "@/components/ui/Button";
import { Input, Textarea } from "@/components/ui/FormControls";
import { Alert, Card, Skeleton, StatusBadge } from "@/components/ui/Primitives";
import { hasClinicPermission } from "@/lib/auth/roles";

interface VerificationState {
  id: string;
  verification_status: "unverified" | "pending" | "verified" | "rejected";
  legal_business_name: string | null;
  registration_number: string | null;
  verification_submitted_at: string | null;
  verification_reviewed_at: string | null;
  verification_notes: string | null;
  verification_applicant_notes: string | null;
}

export default function ClinicVerificationPage() {
  const { clinic, activeRoles } = useClinicAdminContext();
  const canManage = hasClinicPermission(activeRoles, "clinic:settings");

  const [state, setState] = React.useState<VerificationState | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);
  const [legalName, setLegalName] = React.useState("");
  const [registrationNumber, setRegistrationNumber] = React.useState("");
  const [notes, setNotes] = React.useState("");

  const load = React.useCallback(async () => {
    if (!canManage) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/clinics/${clinic.id}/verification`, {
        cache: "no-store",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setError(json?.error?.message ?? "Unable to load verification status.");
        return;
      }
      const data = json.data as VerificationState;
      setState(data);
      setLegalName(data.legal_business_name ?? "");
      setRegistrationNumber(data.registration_number ?? "");
      setNotes(data.verification_applicant_notes ?? "");
    } catch {
      setError("Network error while loading verification status.");
    } finally {
      setLoading(false);
    }
  }, [clinic.id, canManage]);

  React.useEffect(() => {
    void load();
  }, [load]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/clinics/${clinic.id}/verification`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          legalBusinessName: legalName,
          registrationNumber,
          notes: notes.trim() || undefined,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setError(json?.error?.message ?? "Unable to submit verification.");
        return;
      }
      setState(json.data as VerificationState);
      setSuccess(
        "Verification details submitted. A Platform Administrator will review them.",
      );
    } catch {
      setError("Network error while submitting verification.");
    } finally {
      setBusy(false);
    }
  }

  if (!canManage) {
    return (
      <Alert tone="danger" title="Access Denied">
        Only Clinic Owners and Managers can manage organisation verification.
      </Alert>
    );
  }

  const status = state?.verification_status ?? "unverified";
  const tone =
    status === "verified"
      ? "success"
      : status === "pending"
        ? "warning"
        : status === "rejected"
          ? "danger"
          : "neutral";
  const editable = status === "unverified" || status === "rejected";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-balance text-xl font-semibold tracking-[-0.02em] text-coax-text sm:text-2xl">
          Organisation verification
        </h1>
        <p className="mt-0.5 text-sm text-coax-muted">
          Submit your clinic’s legal business details for review by the
          COAX Platform Administration team. Clinics cannot self-approve.
        </p>
      </div>

      {error && (
        <Alert tone="danger">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{error}</span>
            <Button size="sm" variant="outline" onClick={() => void load()}>
              Retry
            </Button>
          </div>
        </Alert>
      )}
      {success && <Alert tone="success">{success}</Alert>}

      {loading ? (
        <div role="status" aria-live="polite" className="space-y-4">
          <Skeleton className="h-28 w-full rounded-2xl" />
          <Skeleton className="h-64 w-full rounded-2xl" />
          <span className="sr-only">Loading verification status…</span>
        </div>
      ) : (
        <>
          <Card
            title="Current verification status"
            actions={
              <StatusBadge label={status.replace("_", " ")} tone={tone} />
            }
          >
            {status === "verified" && (
              <Alert tone="success">
                This clinic has been verified by a COAX Platform Administrator.
              </Alert>
            )}
            {status === "pending" && (
              <Alert tone="warning">
                Your details are awaiting Platform Administrator review. You
                cannot edit them while review is pending.
              </Alert>
            )}
            {status === "rejected" && (
              <Alert tone="danger" title="Verification not approved">
                {state?.verification_notes ||
                  "The review team requested changes. Update the details and resubmit."}
              </Alert>
            )}
            {state?.verification_submitted_at && (
              <p className="mt-3 text-xs text-coax-subtle">
                Submitted{" "}
                {new Date(state.verification_submitted_at).toLocaleString()}
                {state.verification_reviewed_at
                  ? ` · Reviewed ${new Date(state.verification_reviewed_at).toLocaleString()}`
                  : ""}
              </p>
            )}
          </Card>

          <Card title="Business details">
            <form onSubmit={handleSubmit} className="space-y-4">
              <Input
                id="legal-business-name"
                label="Registered legal business name"
                required
                disabled={!editable || busy}
                value={legalName}
                onChange={(e) => setLegalName(e.target.value)}
                placeholder="BrightSmile Dental LLC"
              />
              <Input
                id="registration-number"
                label="Business / clinic registration number"
                required
                disabled={!editable || busy}
                value={registrationNumber}
                onChange={(e) => setRegistrationNumber(e.target.value)}
                placeholder="REG-2026-000123"
              />
              <Textarea
                id="verification-notes"
                label="Supporting notes (optional)"
                disabled={!editable || busy}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Describe the documents you can provide if requested."
              />
              {editable && (
                <Button type="submit" loading={busy}>
                  {busy ? "Submitting…" : "Submit for verification"}
                </Button>
              )}
              {!editable && (
                <p className="text-xs text-coax-subtle">
                  Details are locked while verification is{" "}
                  {status === "pending" ? "pending review" : "approved"}.
                </p>
              )}
            </form>
          </Card>
        </>
      )}
    </div>
  );
}
