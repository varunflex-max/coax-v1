"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/FormControls";
import { Alert, Card, StatusBadge } from "@/components/ui/Primitives";
import { bookingRequestSchema } from "@/modules/contracts";
import { clinicLocalToUtcIso } from "@/lib/time/clinic-time";

export default function ClinicBookingPage() {
  const params = useParams<{ slug: string }>();
  const searchParams = useSearchParams();
  const slug = params.slug ?? "";

  const [liveClinicId, setLiveClinicId] = React.useState<string | null>(null);
  const [liveClinicTimezone, setLiveClinicTimezone] = React.useState<
    string | null
  >(null);
  const [treatments, setTreatments] = React.useState<Array<{
    id: string;
    name: string;
    description: string;
    durationMinutes: number;
    isInstantBookable: boolean;
    displayPriceUsd?: number;
    isActive: boolean;
  }>>([]);
  const [liveDentists, setLiveDentists] = React.useState<{ id: string }[]>([]);
  const [liveSlots, setLiveSlots] = React.useState<
    {
      dentistMembershipId: string;
      dentistName: string;
      startsAt: string;
      endsAt: string;
      label: string;
    }[]
  >([]);
  const [selectedLiveSlot, setSelectedLiveSlot] = React.useState<{
    dentistMembershipId: string;
    startsAt: string;
    label: string;
  } | null>(null);
  const [slotsLoading, setSlotsLoading] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const initialTreatment = searchParams.get("treatment") ?? "";

  const [treatmentId, setTreatmentId] = React.useState(initialTreatment);
  const [preferredDate, setPreferredDate] = React.useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [slotOrWindow, setSlotOrWindow] = React.useState("");
  const [fullName, setFullName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>(
    {},
  );
  const [submittedType, setSubmittedType] = React.useState<
    "instant" | "approval" | null
  >(null);

  React.useEffect(() => {
    if (!slug) return;
    fetch(`/api/site/${encodeURIComponent(slug)}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (json?.ok && json.data?.clinic?.id && !json.data?.unavailable) {
          setLiveClinicId(json.data.clinic.id);
          setLiveClinicTimezone(json.data.clinic.timezone ?? null);
          if (Array.isArray(json.data.treatments) && json.data.treatments.length > 0) {
            const mapped = json.data.treatments.map(
              (t: {
                id: string;
                name: string;
                description?: string;
                duration_minutes: number;
                is_instant_bookable: boolean;
                display_price_usd?: number | null;
              }) => ({
                id: t.id,
                name: t.name,
                description: t.description ?? "",
                durationMinutes: t.duration_minutes,
                isInstantBookable: t.is_instant_bookable,
                displayPriceUsd: t.display_price_usd ?? undefined,
                isActive: true,
              }),
            );
            setTreatments(mapped);
            setTreatmentId((prev) =>
              mapped.some((m: { id: string }) => m.id === prev)
                ? prev
                : mapped[0].id,
            );
          }
          if (Array.isArray(json.data.dentists)) {
            setLiveDentists(json.data.dentists);
          }
        }
      })
      .catch(() => {
        // No fallback - live data only
      });
  }, [slug]);

  const selectedTreatment =
    treatments.find((t) => t.id === treatmentId) ?? treatments[0];

  React.useEffect(() => {
    if (!liveClinicId || !preferredDate || !treatmentId || !selectedTreatment?.isInstantBookable) {
      setLiveSlots([]);
      setSelectedLiveSlot(null);
      return;
    }

    setSlotsLoading(true);
    fetch(
      `/api/clinics/${liveClinicId}/slots?date=${encodeURIComponent(preferredDate)}&treatmentId=${encodeURIComponent(treatmentId)}`,
      { cache: "no-store" },
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (json?.ok && Array.isArray(json.data?.slots)) {
          setLiveSlots(json.data.slots);
          const first = json.data.slots[0] ?? null;
          setSelectedLiveSlot(first);
          if (first) setSlotOrWindow(first.label);
        } else {
          setLiveSlots([]);
          setSelectedLiveSlot(null);
        }
      })
      .catch(() => {
        setLiveSlots([]);
        setSelectedLiveSlot(null);
      })
      .finally(() => setSlotsLoading(false));
  }, [liveClinicId, preferredDate, treatmentId, selectedTreatment?.isInstantBookable]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFieldErrors({});
    setSubmitError(null);

    if (!selectedTreatment) {
      setSubmitError("Please select a treatment.");
      return;
    }

    const parsed = bookingRequestSchema.safeParse({
      treatmentId,
      fullName,
      email,
      phone,
      preferredDate,
      slotOrWindow: selectedTreatment.isInstantBookable
        ? slotOrWindow
        : slotOrWindow || "Morning (Preferred)",
      notes,
    });

    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "");
        if (key && !nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    if (!liveClinicId) {
      setSubmitError(
        "Booking is unavailable because this clinic's live data could not be loaded. Please refresh the page and try again.",
      );
      return;
    }

    setSubmitting(true);
    try {
      let startsAtIso: string;
      let assignedDentistId = liveDentists[0]?.id;

      if (selectedTreatment.isInstantBookable) {
        if (!selectedLiveSlot) {
          setSubmitError(
            "No available time slot is selected for this date. Please pick another date or treatment.",
          );
          return;
        }
        startsAtIso = selectedLiveSlot.startsAt;
        assignedDentistId = selectedLiveSlot.dentistMembershipId;
      } else {
        // Anchor approval requests to clinic-local morning/afternoon so staff
        // see the intended wall-clock time, not a UTC-shifted one.
        const hourMinutes = slotOrWindow.includes("Afternoon") ? 13 * 60 : 9 * 60;
        startsAtIso = clinicLocalToUtcIso(
          preferredDate,
          hourMinutes,
          liveClinicTimezone,
        );
      }

      const res = await fetch(`/api/clinics/${liveClinicId}/bookings`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          treatmentId,
          dentistMembershipId: selectedTreatment.isInstantBookable
            ? assignedDentistId
            : undefined,
          startsAt: startsAtIso,
          fullName,
          email,
          phone,
          patientNotes: notes || undefined,
        }),
      });
      const json = await res.json();
      if (!json.ok) {
        setSubmitError(json.error?.message ?? "Unable to submit booking.");
        return;
      }
      setSubmittedType(
        selectedTreatment.isInstantBookable ? "instant" : "approval",
      );
    } catch {
      setSubmitError("Network error while submitting booking. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (!slug) {
    return (
      <div className="min-h-screen bg-coax-bg flex items-center justify-center">
        <div className="text-center">
          <p className="text-xs font-semibold uppercase tracking-wider text-coax-primary">{slug}.coax.com</p><h1 className="mt-1 text-2xl font-bold tracking-tight text-coax-text sm:text-3xl">Invalid Clinic</h1>
          <p className="mt-2 text-coax-muted">Please visit a valid clinic website.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-coax-bg">
      <header className="coax-glass sticky top-0 z-30 border-b border-coax-border/80">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-4 sm:px-6">
          <Link
            href={`/site/${slug}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-coax-border bg-coax-surface px-3.5 text-xs font-semibold text-coax-primary shadow-2xs transition-colors hover:bg-coax-bg"
          >
            ← Back to {slug}
          </Link>
          <Link
            href={`/site/${slug}/patient`}
            className="inline-flex h-9 items-center rounded-full px-3.5 text-xs font-medium text-coax-muted transition-colors hover:bg-coax-bg hover:text-coax-text"
          >
            Patient Portal
          </Link>
        </div>
      </header>

      <main className="animate-coax-fade-up mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-coax-primary">{slug}.coax.com</p><h1 className="mt-1 text-2xl font-bold tracking-tight text-coax-text sm:text-3xl">
            Book an Appointment
          </h1>
          <p className="mt-1 text-sm text-coax-muted">
            Guest booking is supported — no account required.
          </p>
        </div>

        {submittedType === "instant" && (
          <Alert
            tone="success"
            title={
              liveClinicId
                ? "Appointment Confirmed"
                : "Appointment Confirmed (Preview)"
            }
          >
            Your instant booking for{" "}
            <strong>{selectedTreatment?.name ?? "selected treatment"}</strong> on{" "}
            <strong>{preferredDate}</strong> at <strong>{slotOrWindow}</strong>{" "}
            {liveClinicId
              ? `is confirmed. A confirmation email has been sent to ${email}.`
              : `has been staged. In production, a confirmation email is sent to ${email}.`}
          </Alert>
        )}

        {submittedType === "approval" && (
          <Alert tone="warning" title="Appointment Request Submitted">
            Your request for <strong>{selectedTreatment?.name ?? "selected treatment"}</strong> on{" "}
            <strong>{preferredDate}</strong> has been received with status{" "}
            <strong>Requested</strong>. Clinic staff will review and confirm
            your dentist and exact time via email.
          </Alert>
        )}

        {submitError && (
          <Alert tone="danger" title="Booking Error">
            {submitError}
          </Alert>
        )}

        <Card
          title="Appointment Details"
          actions={
            <StatusBadge
              label={
                selectedTreatment?.isInstantBookable
                  ? "Instant Booking"
                  : "Approval-Based"
              }
              tone={selectedTreatment?.isInstantBookable ? "info" : "warning"}
            />
          }
        >
          <form onSubmit={handleSubmit} className="space-y-4">
            <Select
              id="treatmentId"
              label="Treatment / Service"
              value={treatmentId}
              onChange={(e) => {
                const nextId = e.target.value;
                const nextTreatment = treatments.find((t) => t.id === nextId);
                setTreatmentId(nextId);
                setSubmittedType(null);
                setSubmitError(null);
                setFieldErrors({});
                setSelectedLiveSlot(null);
                setSlotOrWindow(
                  nextTreatment && !nextTreatment.isInstantBookable
                    ? "Morning (08:30–12:00)"
                    : "",
                );
              }}
              options={treatments.map((t) => ({
                value: t.id,
                label: `${t.name} (${t.durationMinutes} min${
                  t.isInstantBookable ? " · Instant" : " · Approval"
                })`,
              }))}
              error={fieldErrors.treatmentId}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                id="preferredDate"
                label="Preferred Date"
                type="date"
                min={new Date().toISOString().slice(0, 10)}
                value={preferredDate}
                onChange={(e) => setPreferredDate(e.target.value)}
                error={fieldErrors.preferredDate}
              />

              {selectedTreatment?.isInstantBookable ? (
                <fieldset className="space-y-1.5">
                  <legend className="text-sm font-medium text-coax-text">
                    Available Time Slots
                  </legend>
                  {liveClinicId ? (
                    slotsLoading ? (
                      <div
                        role="status"
                        aria-label="Checking dentist availability"
                        className="grid grid-cols-2 gap-2 sm:grid-cols-3"
                      >
                        {[0, 1, 2, 3, 4, 5].map((i) => (
                          <div
                            key={i}
                            className="h-11 sm:h-10 animate-pulse rounded-md bg-coax-border"
                          />
                        ))}
                      </div>
                    ) : liveSlots.length === 0 ? (
                      <p className="text-xs text-coax-warning">
                        No open slots on {preferredDate}. Please try another date.
                      </p>
                    ) : (
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {liveSlots.map((slot) => {
                          const isSelected =
                            selectedLiveSlot?.startsAt === slot.startsAt &&
                            selectedLiveSlot?.dentistMembershipId ===
                              slot.dentistMembershipId;
                          return (
                            <button
                              key={`${slot.dentistMembershipId}-${slot.startsAt}`}
                              type="button"
                              aria-pressed={isSelected}
                              onClick={() => {
                                setSelectedLiveSlot(slot);
                                setSlotOrWindow(slot.label);
                              }}
                              className={`h-11 sm:h-10 rounded-full border text-xs font-semibold transition-[color,background-color,border-color,box-shadow,transform] duration-150 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary ${
                                isSelected
                                  ? "border-coax-primary bg-coax-primary text-white shadow-xs"
                                  : "border-coax-border-input bg-coax-surface text-coax-muted hover:border-coax-border-strong hover:bg-coax-bg"
                              }`}
                            >
                              {slot.label}
                            </button>
                          );
                        })}
                      </div>
                    )
                  ) : (
                    <p className="text-xs text-coax-subtle">
                      Loading available slots...
                    </p>
                  )}
                </fieldset>
              ) : (
                <Select
                  id="slotOrWindow"
                  label="Preferred Time Window"
                  value={slotOrWindow}
                  onChange={(e) => setSlotOrWindow(e.target.value)}
                  options={[
                    { value: "Morning (08:30–12:00)", label: "Morning (08:30–12:00)" },
                    { value: "Afternoon (12:00–17:00)", label: "Afternoon (12:00–17:00)" },
                  ]}
                />
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <Input
                id="fullName"
                label="Full Name"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                error={fieldErrors.fullName}
                placeholder="Jane Doe"
              />
              <Input
                id="email"
                label="Email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                error={fieldErrors.email}
                placeholder="jane@example.com"
              />
              <Input
                id="phone"
                label="Phone"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                error={fieldErrors.phone}
                placeholder="+1 555-0100"
              />
            </div>

            <Textarea
              id="notes"
              label="Reason or Notes (Optional)"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Any symptoms or scheduling preferences"
            />

            <Button
              type="submit"
              className="w-full"
              size="lg"
              loading={submitting}
              disabled={submitting || (selectedTreatment?.isInstantBookable && slotsLoading)}
            >
              {selectedTreatment?.isInstantBookable
                ? "Confirm Instant Appointment"
                : "Submit Appointment Request"}
            </Button>
          </form>
        </Card>
      </main>
    </div>
  );
}