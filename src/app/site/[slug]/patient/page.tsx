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
  const slug = params.slug ?? "brightsmile";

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
    try {
      const siteRes = await fetch(`/api/site/${encodeURIComponent(slug)}`, {
        cache: "no-store",
      });
      const siteJson = await siteRes.json();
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
        const apptJson = await apptRes.json();
        if (apptJson.ok) {
          setAppointments(apptJson.data ?? []);
        }
      }
    } catch {
      // Ignore if unauthenticated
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
    const supabase = createSupabaseBrowserClient();
    await supabase.auth.signOut();
    setUserEmail(null);
    setAppointments([]);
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
      const json = await res.json();
      if (!json.ok) {
        setError(json.error?.message ?? "Unable to cancel appointment.");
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
            needed.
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
                      {appt.status !== "cancelled" &&
                        appt.status !== "completed" && (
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
        description="Are you sure you want to cancel this appointment?"
        confirmLabel="Confirm Cancellation"
        confirmVariant="danger"
        onCancel={() => setCancelTarget(null)}
        onConfirm={handleConfirmCancel}
      />
    </div>
  );
}
