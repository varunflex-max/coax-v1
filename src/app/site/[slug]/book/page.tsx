"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/FormControls";
import { Alert, Card, StatusBadge } from "@/components/ui/Primitives";
import { bookingRequestSchema } from "@/modules/contracts";
import { clinicLocalToUtcIso, formatClinicDateYmd } from "@/lib/time/clinic-time";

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
  const [slotsRefreshKey, setSlotsRefreshKey] = React.useState(0);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [clinicLoadError, setClinicLoadError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const submittingRef = React.useRef(false);
  const [clinicNotFound, setClinicNotFound] = React.useState(false);
  const [clinicLoading, setClinicLoading] = React.useState(true);

  const initialTreatment = searchParams.get("treatment") ?? "";

  const [treatmentId, setTreatmentId] = React.useState(initialTreatment);
  const [preferredDate, setPreferredDate] = React.useState("");
  const [slotOrWindow, setSlotOrWindow] = React.useState("");
  const [minDate, setMinDate] = React.useState("");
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
  const [bookStep, setBookStep] = React.useState<1 | 2 | 3>(1);

  React.useEffect(() => {
    if (!slug) {
      setClinicLoading(false);
      return;
    }
    setClinicLoading(true);
    setClinicLoadError(null);
    fetch(`/api/site/${encodeURIComponent(slug)}`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) {
          if (res.status === 404) {
            setClinicNotFound(true);
          } else {
            setClinicLoadError("Unable to load clinic booking details. Please refresh and try again.");
          }
          return null;
        }
        return res.json().catch(() => null);
      })
      .then((json) => {
        if (!json) return;
        if (json?.ok && json.data?.unavailable) {
          setClinicLoadError("This clinic is currently unavailable for online booking.");
          return;
        }
        if (json?.ok && json.data?.clinic?.id && !json.data?.unavailable) {
          setLiveClinicId(json.data.clinic.id);
          const clinicTz = json.data.clinic.timezone ?? null;
          setLiveClinicTimezone(clinicTz);
          // Initialize preferred date and min date in clinic's local timezone
          const todayInClinic = formatClinicDateYmd(new Date(), clinicTz);
          setPreferredDate(todayInClinic);
          setMinDate(todayInClinic);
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
        setClinicLoadError("Network error while loading clinic booking details. Please refresh and try again.");
      })
      .finally(() => {
        setClinicLoading(false);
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

    const controller = new AbortController();
    setSlotsLoading(true);
    fetch(
      `/api/clinics/${liveClinicId}/slots?date=${encodeURIComponent(preferredDate)}&treatmentId=${encodeURIComponent(treatmentId)}`,
      { cache: "no-store", signal: controller.signal },
    )
      .then((res) => (res.ok ? res.json().catch(() => null) : null))
      .then((json) => {
        if (controller.signal.aborted) return;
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
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setLiveSlots([]);
        setSelectedLiveSlot(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setSlotsLoading(false);
      });

    return () => controller.abort();
  }, [liveClinicId, preferredDate, treatmentId, selectedTreatment?.isInstantBookable, slotsRefreshKey]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submittingRef.current) return;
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
        "Booking is unavailable because this clinic’s live data could not be loaded. Please refresh the page and try again.",
      );
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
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
        signal: controller.signal,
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
      const json = await res.json().catch(() => null);
      if (!json || !json.ok) {
        const errCode = json?.error?.code;
        if (errCode === "CONFLICT" || errCode === "SLOT_UNAVAILABLE") {
          setSlotsRefreshKey((k) => k + 1);
          setSelectedLiveSlot(null);
        }
        setSubmitError(
          json?.error?.message ??
            "The booking server returned an unexpected response. Please try again.",
        );
        return;
      }
      setSubmittedType(
        selectedTreatment.isInstantBookable ? "instant" : "approval",
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setSubmitError(
          "The booking request timed out. Please check your connection and try again.",
        );
      } else {
        setSubmitError("Network error while submitting booking. Please try again.");
      }
    } finally {
      clearTimeout(timer);
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  if (!slug) {
    return (
      <div className="min-h-screen bg-coax-bg flex items-center justify-center">
        <div className="text-center">
          <p className="text-xs font-semibold uppercase tracking-wider text-coax-primary">COAX Booking</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-coax-text sm:text-3xl">Invalid Clinic</h1>
          <p className="mt-2 text-coax-muted">Please visit a valid clinic website.</p>
        </div>
      </div>
    );
  }

  if (clinicLoading) {
    return (
      <div className="coax-page-backdrop min-h-screen">
        <header className="coax-glass sticky top-0 z-30 border-b border-coax-border/80">
          <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-4 sm:px-6">
            <Link
              href={`/site/${slug}`}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-coax-border bg-coax-surface px-3.5 text-xs font-semibold text-coax-primary shadow-2xs transition-colors hover:bg-coax-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary sm:h-9 sm:min-h-9"
            >
              ← Back to {slug}
            </Link>
          </div>
        </header>
        <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
          <p className="text-center text-sm text-coax-muted">Loading clinic booking details…</p>
        </main>
      </div>
    );
  }

  if (clinicNotFound) {
    return (
      <div className="coax-page-backdrop min-h-screen">
        <header className="coax-glass sticky top-0 z-30 border-b border-coax-border/80">
          <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-4 sm:px-6">
            <Link
              href={`/site/${slug}`}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-coax-border bg-coax-surface px-3.5 text-xs font-semibold text-coax-primary shadow-2xs transition-colors hover:bg-coax-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary sm:h-9 sm:min-h-9"
            >
              ← Back to {slug}
            </Link>
          </div>
        </header>
        <main className="animate-coax-fade-up mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
          <div className="text-center">
            <p className="text-xs font-semibold uppercase tracking-wider text-coax-primary">{slug}.coax.com</p>
            <h1 className="font-display mt-1 text-3xl font-medium tracking-[-0.025em] text-coax-text sm:text-4xl">
              Clinic Not Found
            </h1>
            <p className="mt-2 text-coax-muted">
              This clinic website does not exist or is not available for booking.
            </p>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="coax-page-backdrop min-h-screen">
      <header className="coax-glass sticky top-0 z-30 border-b border-coax-border/80">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-4 sm:px-6">
          <Link
            href={`/site/${slug}`}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-coax-border bg-coax-surface px-3.5 text-xs font-semibold text-coax-primary shadow-2xs transition-colors hover:bg-coax-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary sm:h-9 sm:min-h-9"
          >
            ← Back to {slug}
          </Link>
          <Link
            href={`/site/${slug}/patient`}
            className="inline-flex min-h-11 items-center rounded-full border border-coax-border/70 bg-white/70 px-3.5 text-xs font-semibold text-coax-text transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary sm:h-9 sm:min-h-9"
          >
            Patient Portal
          </Link>
        </div>
      </header>

      <main className="animate-coax-fade-up mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
        <div>
          <p className="text-caption font-semibold uppercase tracking-wider text-coax-primary">{slug}.coax.com</p>
          <h1 className="text-hero mt-1.5 text-coax-text">
            Book an Appointment
          </h1>
          <p className="mt-1 text-body text-coax-muted">
            Guest booking is supported — no account required.
          </p>
        </div>

        {submittedType === "instant" && (
          <Alert tone="success" title="Appointment Confirmed">
            Your instant booking for{" "}
            <strong>{selectedTreatment?.name ?? "selected treatment"}</strong> on{" "}
            <strong>{preferredDate}</strong> at <strong>{slotOrWindow}</strong>{" "}
            {liveClinicTimezone ? `(${liveClinicTimezone}) ` : ""}
            is confirmed. A confirmation email has been sent to {email}.
          </Alert>
        )}

        {submittedType === "approval" && (
          <Alert tone="warning" title="Appointment Request Submitted">
            Your request for <strong>{selectedTreatment?.name ?? "selected treatment"}</strong> on{" "}
            <strong>{preferredDate}</strong>
            {liveClinicTimezone ? ` (${liveClinicTimezone})` : ""} has been received with status{" "}
            <strong>Requested</strong>. Clinic staff will review and confirm
            your dentist and exact time via email.
          </Alert>
        )}

        {clinicLoadError && (
          <Alert tone="danger" title="Booking Unavailable">
            {clinicLoadError}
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
          {/* Step-by-step Booking Stepper */}
          <nav
            aria-label="Booking steps"
            className="mb-5 grid grid-cols-3 gap-1.5 rounded-2xl border border-coax-border/45 bg-coax-bg/45 p-1"
          >
            {(
              [
                { num: 1 as const, label: "Service & Time" },
                { num: 2 as const, label: "Your Details" },
                { num: 3 as const, label: "Confirm" },
              ]
            ).map((s) => {
              const active = bookStep === s.num;
              const completed = bookStep > s.num;
              return (
                <button
                  key={s.num}
                  type="button"
                  aria-current={active ? "step" : undefined}
                  onClick={() => setBookStep(s.num)}
                  className={`flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-caption font-semibold leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary ${
                    active
                      ? "bg-coax-primary text-white shadow-xs"
                      : completed
                        ? "bg-coax-primary-tint/70 text-coax-primary hover:bg-coax-primary-tint"
                        : "text-coax-muted hover:bg-white/75 hover:text-coax-text"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`inline-flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold tabular-nums ${
                      active
                        ? "bg-white/20 text-white"
                        : completed
                          ? "bg-coax-primary text-white"
                          : "bg-coax-border/70 text-coax-muted"
                    }`}
                  >
                    {completed ? "✓" : s.num}
                  </span>
                  <span className="truncate">{s.label}</span>
                </button>
              );
            })}
          </nav>

          <form onSubmit={handleSubmit} className="space-y-5">
            {bookStep === 1 && (
              <div className="animate-coax-fade-up space-y-5">
                <fieldset className="space-y-2">
                  <legend className="text-label font-semibold text-coax-text">
                    Treatment / Service
                  </legend>
                  {treatments.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-coax-border-strong bg-coax-bg/40 px-4 py-5 text-center text-caption text-coax-muted">
                      No published treatments found for <strong>{slug}</strong> yet. Once the clinic publishes services, they will appear here.
                    </div>
                  ) : (
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {treatments.map((t) => {
                        const selected = treatmentId === t.id;
                        return (
                          <button
                            key={t.id}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => {
                              setTreatmentId(t.id);
                              setSubmittedType(null);
                              setSubmitError(null);
                              setFieldErrors({});
                              setSelectedLiveSlot(null);
                              setSlotOrWindow(
                                !t.isInstantBookable ? "Morning (08:30–12:00)" : "",
                              );
                            }}
                            className={`flex cursor-pointer flex-col rounded-xl border p-3.5 text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary ${
                              selected
                                ? "border-coax-primary bg-coax-primary-tint/65 ring-1 ring-coax-primary/25 shadow-xs"
                                : "border-coax-border/60 bg-white/85 hover:border-coax-primary/40 hover:bg-white"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-h3 text-coax-text">
                                {t.name}
                              </span>
                              {t.displayPriceUsd != null && (
                                <span className="shrink-0 text-caption font-bold tabular-nums text-coax-primary">
                                  ${t.displayPriceUsd}
                                </span>
                              )}
                            </div>
                            <span className="mt-1 text-caption text-coax-subtle">
                              {t.durationMinutes} min ·{" "}
                              {t.isInstantBookable ? "Instant booking" : "Approval required"}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {fieldErrors.treatmentId && (
                    <p role="alert" className="text-caption font-medium text-coax-danger">
                      {fieldErrors.treatmentId}
                    </p>
                  )}
                </fieldset>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Input
                    id="preferredDate"
                    label="Preferred Date"
                    type="date"
                    min={minDate}
                    value={preferredDate}
                    onChange={(e) => setPreferredDate(e.target.value)}
                    error={fieldErrors.preferredDate}
                  />

                  {selectedTreatment?.isInstantBookable ? (
                    <fieldset className="space-y-1.5">
                      <legend className="text-label font-medium text-coax-text">
                        Available Time Slots
                        {liveClinicTimezone ? (
                          <span className="ml-1.5 text-caption font-normal text-coax-subtle">
                            ({liveClinicTimezone})
                          </span>
                        ) : null}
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
                          <p
                            role="status"
                            className="rounded-xl border border-coax-warning-border bg-coax-warning-bg px-3 py-2.5 text-caption font-medium text-coax-warning"
                          >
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
                                  className={`h-11 sm:h-10 cursor-pointer rounded-full border text-caption font-semibold transition-[color,background-color,border-color,box-shadow,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary ${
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
                        <p className="text-caption text-coax-subtle">
                          Loading available slots...
                        </p>
                      )}
                    </fieldset>
                  ) : (
                    <Select
                      id="slotOrWindow"
                      label={
                        liveClinicTimezone
                          ? `Preferred Time Window (${liveClinicTimezone})`
                          : "Preferred Time Window"
                      }
                      value={slotOrWindow}
                      onChange={(e) => setSlotOrWindow(e.target.value)}
                      error={fieldErrors.slotOrWindow}
                      options={[
                        { value: "Morning (08:30–12:00)", label: "Morning (08:30–12:00)" },
                        { value: "Afternoon (12:00–17:00)", label: "Afternoon (12:00–17:00)" },
                      ]}
                    />
                  )}
                </div>

                {selectedTreatment?.isInstantBookable && fieldErrors.slotOrWindow && (
                  <p role="alert" className="text-xs font-medium text-coax-danger">
                    {fieldErrors.slotOrWindow}
                  </p>
                )}

                <div className="flex justify-end pt-1">
                  <Button
                    type="button"
                    disabled={Boolean(clinicLoadError) || treatments.length === 0}
                    onClick={() => {
                      const step1Errors: Record<string, string> = {};
                      if (!selectedTreatment) {
                        step1Errors.treatmentId = "Please select a treatment.";
                      }
                      if (!preferredDate) {
                        step1Errors.preferredDate = "Please select a date.";
                      }
                      if (selectedTreatment?.isInstantBookable && !selectedLiveSlot) {
                        step1Errors.slotOrWindow = "Please select an available time slot.";
                      }
                      if (Object.keys(step1Errors).length > 0) {
                        setFieldErrors(step1Errors);
                        return;
                      }
                      setFieldErrors({});
                      setBookStep(2);
                    }}
                  >
                    Next: Your Details →
                  </Button>
                </div>
              </div>
            )}

            {bookStep === 2 && (
              <div className="animate-coax-fade-up space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <Input
                      id="fullName"
                      label="Full Name"
                      autoComplete="name"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      error={fieldErrors.fullName}
                      placeholder="Jane Doe"
                    />
                  </div>
                  <Input
                    id="email"
                    label="Email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    error={fieldErrors.email}
                    placeholder="jane@example.com"
                  />
                  <Input
                    id="phone"
                    label="Phone"
                    type="tel"
                    autoComplete="tel"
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

                <div className="flex items-center justify-between gap-3 pt-1">
                  <Button type="button" variant="outline" onClick={() => setBookStep(1)}>
                    ← Back
                  </Button>
                  <Button
                    type="button"
                    onClick={() => {
                      const step2Errors: Record<string, string> = {};
                      if (fullName.trim().length < 2) {
                        step2Errors.fullName = "Full name is required.";
                      }
                      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
                        step2Errors.email = "Valid email is required.";
                      }
                      if (phone.trim().length < 6) {
                        step2Errors.phone = "Phone number is required.";
                      }
                      if (Object.keys(step2Errors).length > 0) {
                        setFieldErrors(step2Errors);
                        return;
                      }
                      setFieldErrors({});
                      setBookStep(3);
                    }}
                  >
                    Next: Review →
                  </Button>
                </div>
              </div>
            )}

            {bookStep === 3 && (
              <div className="animate-coax-fade-up space-y-4">
                <div className="divide-y divide-coax-border/40 rounded-xl border border-coax-border/60 bg-coax-surface/90 text-sm">
                  <div className="flex items-start justify-between gap-4 px-4 py-3">
                    <span className="shrink-0 text-coax-muted">Service</span>
                    <span className="min-w-0 break-words text-right font-semibold text-coax-text">
                      {selectedTreatment?.name ?? "Not selected"}
                    </span>
                  </div>
                  <div className="flex items-start justify-between gap-4 px-4 py-3">
                    <span className="shrink-0 text-coax-muted">Date &amp; Time</span>
                    <span className="min-w-0 break-words text-right font-semibold tabular-nums text-coax-text">
                      {preferredDate} · {slotOrWindow || (selectedTreatment?.isInstantBookable ? "Select a slot" : "Morning (08:30–12:00)")}
                      {liveClinicTimezone ? ` (${liveClinicTimezone})` : ""}
                    </span>
                  </div>
                  <div className="flex items-start justify-between gap-4 px-4 py-3">
                    <span className="shrink-0 text-coax-muted">Patient</span>
                    <span className="min-w-0 break-words text-right font-semibold text-coax-text">
                      {fullName || "—"}
                    </span>
                  </div>
                  <div className="flex items-start justify-between gap-4 px-4 py-3">
                    <span className="shrink-0 text-coax-muted">Contact</span>
                    <span className="min-w-0 break-words text-right tabular-nums text-coax-text">
                      {email || "—"} {phone ? `· ${phone}` : ""}
                    </span>
                  </div>
                </div>

                {Object.keys(fieldErrors).length > 0 && (
                  <Alert tone="danger">
                    <p className="font-semibold">Please fix the following:</p>
                    <ul className="mt-1 list-disc list-inside text-sm">
                      {Object.entries(fieldErrors).map(([key, msg]) => {
                        const labelMap: Record<string, string> = {
                          treatmentId: "Treatment",
                          preferredDate: "Preferred date",
                          slotOrWindow: "Time slot",
                          fullName: "Full name",
                          email: "Email address",
                          phone: "Phone number",
                          notes: "Notes",
                        };
                        return (
                          <li key={key}>
                            {labelMap[key] ?? key}: {msg}
                          </li>
                        );
                      })}
                    </ul>
                  </Alert>
                )}

                {selectedTreatment?.isInstantBookable && !slotsLoading && !selectedLiveSlot && (
                  <p
                    id="instant-slot-unavailable-note"
                    role="status"
                    className="rounded-lg border border-coax-warning-border bg-coax-warning-bg px-3.5 py-2.5 text-sm text-coax-warning-text"
                  >
                    Instant booking requires an available time slot. Go back to Step 1 and pick a date with open slots before confirming.
                  </p>
                )}

                <div className="flex flex-col-reverse gap-2.5 pt-1 sm:flex-row sm:items-center sm:justify-between">
                  <Button type="button" variant="outline" onClick={() => setBookStep(2)}>
                    ← Back
                  </Button>
                  <Button
                    type="submit"
                    size="lg"
                    className="w-full sm:w-auto"
                    loading={submitting}
                    disabled={
                      submitting ||
                      Boolean(selectedTreatment?.isInstantBookable && (slotsLoading || !selectedLiveSlot))
                    }
                    aria-describedby={
                      selectedTreatment?.isInstantBookable && !slotsLoading && !selectedLiveSlot
                        ? "instant-slot-unavailable-note"
                        : undefined
                    }
                  >
                    {selectedTreatment?.isInstantBookable
                      ? "Confirm Instant Appointment"
                      : "Submit Appointment Request"}
                  </Button>
                </div>
              </div>
            )}
          </form>
        </Card>
      </main>
    </div>
  );
}