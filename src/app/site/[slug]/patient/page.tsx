"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Input } from "@/components/ui/FormControls";
import { Alert, Card, EmptyState, StatusBadge } from "@/components/ui/Primitives";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { unwrapRelation } from "@/lib/supabase/relations";

interface PortalAppointmentRow {
  id: string;
  starts_at: string;
  status: string;
  treatments?: { name?: string } | { name?: string }[];
  clinic_memberships?:
    | { profiles?: { full_name?: string } | { full_name?: string }[] }
    | { profiles?: { full_name?: string } | { full_name?: string }[] }[];
}

export default function PatientPortalPage() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug?.trim() ?? "";

  const [userEmail, setUserEmail] = React.useState<string | null>(null);
  const [liveClinicId, setLiveClinicId] = React.useState<string | null>(null);
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [appointments, setAppointments] = React.useState<PortalAppointmentRow[]>(
    [],
  );
  const [cancelTarget, setCancelTarget] =
    React.useState<PortalAppointmentRow | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const loadPortal = React.useCallback(async () => {
    if (!slug) {
      setError("Clinic identifier is missing from this URL.");
      return;
    }
    setError(null);
    try {
      const siteRes = await fetch(`/api/site/${encodeURIComponent(slug)}`, {
        cache: "no-store",
      });
      const siteJson = await siteRes.json().catch(() => null);
      if (!siteRes.ok || !siteJson?.ok) {
        setError(
          siteRes.status === 404
            ? "This clinic website could not be found."
            : siteJson?.error?.message ?? "Unable to load clinic portal.",
        );
        return;
      }
      if (siteJson.data?.unavailable) {
        setError("This clinic portal is temporarily unavailable.");
        setLiveClinicId(null);
        setAppointments([]);
        return;
      }
      const cId = siteJson?.data?.clinic?.id as string | undefined;
      if (cId) setLiveClinicId(cId);

      const supabase = createSupabaseBrowserClient();
      const { data } = await supabase.auth.getUser();
      if (!data.user?.email) {
        setUserEmail(null);
        return;
      }
      setUserEmail(data.user.email);

      if (cId) {
        const apptRes = await fetch(`/api/clinics/${cId}/portal`, {
          cache: "no-store",
        });
        const apptJson = await apptRes.json().catch(() => null);
        if (!apptRes.ok || !apptJson?.ok) {
          setError(
            apptJson?.error?.message ?? "Unable to load your appointments.",
          );
          return;
        }
        setAppointments(apptJson.data ?? []);
      }
    } catch {
      setError("Network error while loading the patient portal. Please try again.");
    }
  }, [slug]);

  React.useEffect(() => {
    void loadPortal();
  }, [loadPortal]);

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (signInErr) {
        setError(signInErr.message);
        return;
      }
      await loadPortal();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to sign in.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSignOut() {
    setError(null);
    try {
      const supabase = createSupabaseBrowserClient();
      await supabase.auth.signOut();
      setUserEmail(null);
      setAppointments([]);
    } catch {
      setError("Unable to sign out right now. Please try again.");
    }
  }

  async function handleConfirmCancel() {
    if (!cancelTarget || !liveClinicId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/clinics/${liveClinicId}/portal`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          appointmentId: cancelTarget.id,
          action: "cancel",
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setError(json?.error?.message ?? "Unable to cancel appointment.");
        return;
      }
      setCancelTarget(null);
      await loadPortal();
    } catch {
      setError("Network error while cancelling appointment. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!slug) {
    return (
      <div className="min-h-screen bg-coax-bg px-4 py-16 sm:px-6">
        <div className="mx-auto max-w-xl">
          <Alert tone="danger" title="Clinic not found">
            <p>This patient portal link is missing a clinic identifier.</p>
            <Link
              href="/"
              className="mt-3 inline-flex h-9 items-center rounded-full border border-coax-border bg-coax-surface px-4 text-xs font-semibold text-coax-primary hover:bg-coax-bg"
            >
              Back to COAX
            </Link>
          </Alert>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-coax-bg">
      <header className="coax-glass sticky top-0 z-30 border-b border-coax-border/80">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Link
            href={`/site/${slug}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-coax-border bg-coax-surface px-3.5 text-xs font-semibold text-coax-primary shadow-2xs transition-colors hover:bg-coax-bg"
          >
            ← Back to {slug}
          </Link>
          {userEmail && (
            <Button size="sm" pill variant="outline" onClick={handleSignOut}>
              Sign Out
            </Button>
          )}
        </div>
      </header>

      <main className="animate-coax-fade-up mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6 sm:py-12">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-coax-primary">{slug}.coax.com</p><h1 className="mt-1 text-2xl font-bold tracking-tight text-coax-text sm:text-3xl">Patient Portal</h1>
          <p className="mt-1 text-sm text-coax-muted">
            Optional patient account to view upcoming appointments and cancel if
            needed. To reschedule, cancel your appointment below and book a new
            time on the clinic website.
          </p>
        </div>

        {error && <Alert tone="danger">{error}</Alert>}

        {!userEmail ? (
          <Card title="Sign In to Your Patient Account">
            <form className="max-w-sm space-y-4" onSubmit={handleSignIn}>
              <Input
                id="patient-email"
                label="Email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <Input
                id="patient-password"
                label="Password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <Button type="submit" disabled={busy}>
                {busy ? "Signing in…" : "Sign In to My Appointments"}
              </Button>
            </form>
          </Card>
        ) : appointments.length === 0 ? (
          <EmptyState
            title="No upcoming appointments"
            description="Book an appointment on the clinic website whenever you're ready."
            action={
              <Link
                href={`/site/${slug}/book`}
                className="inline-flex min-h-11 items-center justify-center rounded-lg bg-coax-primary px-5 py-2 text-sm font-semibold text-white shadow-xs hover:bg-coax-primary-hover transition-colors"
              >
                Book Appointment
              </Link>
            }
          />
        ) : (
          <Card title={`Upcoming Appointments (${userEmail})`}>
            <div className="divide-y divide-coax-border">
              {appointments.map((appt) => {
                const treatment = unwrapRelation(appt.treatments);
                const membership = unwrapRelation(appt.clinic_memberships);
                const dentistProfile = unwrapRelation(membership?.profiles);

                return (
                  <div
                    key={appt.id}
                    className="flex flex-wrap items-center justify-between gap-4 py-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-coax-text">
                        {treatment?.name ?? "Appointment"}
                      </p>
                      <p className="text-xs text-coax-muted">
                        {new Date(appt.starts_at).toLocaleString()} ·{" "}
                        {dentistProfile?.full_name ?? "Dentist to be assigned"}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge
                        label={appt.status}
                        tone={
                          appt.status === "cancelled"
                            ? "danger"
                            : appt.status === "confirmed"
                              ? "success"
                              : "warning"
                        }
                      />
                      {(appt.status === "requested" ||
                        appt.status === "confirmed" ||
                        appt.status === "rescheduled") && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => setCancelTarget(appt)}
                          >
                            Cancel
                          </Button>
                        )}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        )}
      </main>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel Appointment?"
        description="Are you sure you want to cancel this appointment? To reschedule, cancel this booking and select a new time on the clinic website."
        confirmLabel="Confirm Cancellation"
        confirmVariant="danger"
        onCancel={() => setCancelTarget(null)}
        onConfirm={handleConfirmCancel}
      />
    </div>
  );
}
