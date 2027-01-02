"use client";

import * as React from "react";
import Link from "next/link";
import { SpatialCard } from "@/components/motion/SpatialCard";
import { CoaxLogo } from "@/components/shared/CoaxLogo";
import { MotionProgressBar } from "@/components/ui/Motion";

type TabId = "overview" | "queue" | "patients" | "schedules" | "website";
type ApptStatus = "pending" | "confirmed" | "checked_in" | "completed";

interface PreviewAppt {
  id: string;
  time: string;
  patient: string;
  treatment: string;
  doctor: string;
  allergy: string | null;
  condition: string;
  status: ApptStatus;
}

const CLINICS = [
  { id: "brightsmile", name: "BrightSmile Studio", slug: "brightsmile" },
] as const;

const INITIAL_APPTS: Record<string, PreviewAppt[]> = {
  brightsmile: [
    {
      id: "bs-1",
      time: "09:30",
      patient: "Aria Menon",
      treatment: "Routine Cleaning",
      doctor: "Dr. Chen",
      allergy: "Penicillin",
      condition: "Asthma (mild)",
      status: "checked_in",
    },
    {
      id: "bs-2",
      time: "10:15",
      patient: "Daniel Brooks",
      treatment: "Crown Consult",
      doctor: "Dr. Patel",
      allergy: "Latex sensitivity",
      condition: "None recorded",
      status: "pending",
    },
    {
      id: "bs-3",
      time: "11:00",
      patient: "Sofia Alvarez",
      treatment: "Whitening Review",
      doctor: "Dr. Miller",
      allergy: null,
      condition: "Sensitive enamel",
      status: "confirmed",
    },
    {
      id: "bs-4",
      time: "13:30",
      patient: "Noah Verma",
      treatment: "Implant Follow-up",
      doctor: "Dr. Patel",
      allergy: "Ibuprofen",
      condition: "Hypertension",
      status: "completed",
    },
  ],
};

const TABS: { id: TabId; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "queue", label: "Queue" },
  { id: "patients", label: "Patients" },
  { id: "schedules", label: "Schedules" },
  { id: "website", label: "Website" },
];

const STATUS_META: Record<
  ApptStatus,
  { label: string; badge: string; next: ApptStatus; action: string }
> = {
  pending: {
    label: "Pending",
    badge: "bg-coax-warning-bg text-coax-warning border-coax-warning-border",
    next: "confirmed",
    action: "Approve",
  },
  confirmed: {
    label: "Confirmed",
    badge: "bg-coax-info-bg text-coax-info border-coax-info-border",
    next: "checked_in",
    action: "Check in",
  },
  checked_in: {
    label: "Checked In",
    badge: "bg-coax-success-bg text-coax-success border-coax-success-border",
    next: "completed",
    action: "Complete",
  },
  completed: {
    label: "Completed",
    badge: "bg-coax-primary-tint text-coax-primary border-coax-primary/25",
    next: "pending",
    action: "Reset",
  },
};

const SCHEDULE_SLOTS = [
  { doctor: "Dr. Chen", chair: "Chair 1", slots: ["09:00", "10:30", "14:00", "16:00"] },
  { doctor: "Dr. Patel", chair: "Chair 2", slots: ["09:30", "11:15", "13:30", "15:30"] },
  { doctor: "Dr. Miller", chair: "Chair 3", slots: ["10:00", "11:00", "14:30", "16:30"] },
];

export function InteractivePreviewStage() {
  const clinic = CLINICS[0];
  const clinicId = clinic.id;
  const [activeTab, setActiveTab] = React.useState<TabId>("overview");
  const [apptsByClinic, setApptsByClinic] = React.useState<Record<string, PreviewAppt[]>>(INITIAL_APPTS);
  const [selectedPatientId, setSelectedPatientId] = React.useState<string>("bs-1");
  const [queueFilter, setQueueFilter] = React.useState<"all" | ApptStatus>("all");
  const [bookedSlots, setBookedSlots] = React.useState<Record<string, boolean>>({
    "Dr. Chen-09:00": true,
    "Dr. Chen-10:30": true,
    "Dr. Patel-09:30": true,
    "Dr. Patel-13:30": true,
    "Dr. Miller-11:00": true,
  });
  const [instantBooking, setInstantBooking] = React.useState(true);

  const appts = apptsByClinic[clinicId] ?? [];
  const selectedPatient =
    appts.find((a) => a.id === selectedPatientId) ?? appts[0];

  const completedOrActive = appts.filter(
    (a) => a.status === "checked_in" || a.status === "completed" || a.status === "confirmed",
  ).length;
  const utilization =
    appts.length > 0 ? Math.round((completedOrActive / appts.length) * 100) : 0;

  function cycleStatus(id: string) {
    setApptsByClinic((prev) => ({
      ...prev,
      [clinicId]: (prev[clinicId] ?? []).map((a) =>
        a.id === id ? { ...a, status: STATUS_META[a.status].next } : a,
      ),
    }));
  }

  function toggleSlot(key: string) {
    setBookedSlots((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  const filteredAppts =
    queueFilter === "all"
      ? appts
      : appts.filter((a) => a.status === queueFilter);

  return (
    <div className="coax-hero-parallax-visual mx-auto mt-8 w-full max-w-full lg:mt-0">
      <SpatialCard
        className="coax-layer-panel coax-delay-6 coax-glass-panel coax-pop-depth overflow-hidden rounded-2xl border p-2.5 sm:p-3"
      >
        {/* Top Browser Bar */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-2.5 py-1">
          <div className="flex items-center gap-2">
            <CoaxLogo variant="dark" size="sm" className="h-[15px]" />
          </div>
          <span className="coax-apple-badge hidden max-w-[14rem] truncate rounded-full border border-white/80 bg-white/75 px-3.5 py-0.5 font-mono text-[11px] font-medium text-coax-muted sm:inline-flex sm:max-w-none">
            app.coax.dental/{clinic.slug}/{activeTab}
          </span>
          <span className="rounded-full bg-coax-success-bg px-2.5 py-0.5 text-[10px] font-semibold text-coax-success">
            Interactive preview
          </span>
        </div>

        {/* Mobile / Tablet Tab Strip */}
        <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1 lg:hidden">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-11 shrink-0 cursor-pointer rounded-full px-4 py-1.5 text-xs font-semibold transition-colors duration-[400ms] sm:min-h-9 ${
                activeTab === tab.id
                  ? "bg-coax-primary text-white"
                  : "border border-coax-border bg-white/70 text-coax-muted"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="grid gap-2.5 lg:grid-cols-[10.5rem_minmax(0,1fr)]">
          {/* Interactive Dark Forest Teal Sidebar */}
          <div className="coax-glass-sidebar hidden flex-col justify-between rounded-xl border p-3 text-[#f8f7f3] lg:flex">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#c8dcd4]">
                Active Clinic
              </p>
              <div
                id="preview-clinic-switcher"
                className="mt-1.5 flex w-full items-center rounded-xl border border-white/20 bg-white/10 px-2.5 py-1.5 font-display text-xs font-semibold text-white"
              >
                {clinic.name}
              </div>

              <ul className="mt-5 space-y-1">
                {TABS.map((tab) => {
                  const isActive = activeTab === tab.id;
                  return (
                    <li key={tab.id}>
                      <button
                        type="button"
                        onClick={() => setActiveTab(tab.id)}
                        className={`flex w-full cursor-pointer items-center justify-between rounded-full px-3 py-1.5 text-left text-xs transition-all duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                          isActive
                            ? "coax-apple-badge border border-[#c8dcd4]/40 bg-white/18 font-semibold text-white"
                            : "text-coax-on-primary-muted hover:bg-white/10 hover:text-white"
                        }`}
                      >
                        <span>{tab.label}</span>
                        {tab.id === "queue" && (
                          <span className="rounded-full bg-white/15 px-1.5 py-0.5 text-[10px] tabular-nums">
                            {appts.filter((a) => a.status === "pending").length}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="mt-6 rounded-xl border border-white/18 bg-white/10 p-3 text-[11px]">
              <p className="text-coax-on-primary-muted">Isolation</p>
              <p className="mt-0.5 font-semibold text-white">
                {CLINICS.length} of 5 clinics
              </p>
            </div>
          </div>

          {/* Center Interactive Workspace */}
          <div className="min-h-[15.5rem] rounded-xl border border-white/85 bg-white/88 p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.95)] sm:p-4">
            {(activeTab === "overview" || activeTab === "queue") && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-coax-subtle">
                      {activeTab === "overview" ? "Today's Queue" : "Queue Controls"}
                    </p>
                    <p className="font-display mt-0.5 text-lg font-semibold text-coax-text sm:text-xl">
                      {filteredAppts.length} appointment
                      {filteredAppts.length === 1 ? "" : "s"}
                    </p>
                  </div>
                  {activeTab === "queue" ? (
                    <div className="flex flex-wrap gap-1">
                      {(["all", "pending", "confirmed", "checked_in"] as const).map(
                        (f) => (
                          <button
                            key={f}
                            type="button"
                            onClick={() => setQueueFilter(f)}
                            className={`inline-flex min-h-11 cursor-pointer items-center rounded-full px-3 py-1 text-[10px] font-semibold transition-colors sm:min-h-7 sm:px-2.5 ${
                              queueFilter === f
                                ? "bg-coax-primary text-white"
                                : "bg-coax-bg/80 text-coax-muted hover:text-coax-text"
                            }`}
                          >
                            {f === "all" ? "All" : STATUS_META[f].label}
                          </button>
                        ),
                      )}
                    </div>
                  ) : (
                    <span className="coax-apple-badge rounded-full border border-coax-primary/18 bg-coax-primary-tint px-3 py-1 text-[11px] font-semibold text-coax-primary tabular-nums">
                      {utilization}% active
                    </span>
                  )}
                </div>

                <ul className="mt-4 divide-y divide-coax-border/55">
                  {filteredAppts.map((item) => {
                    const meta = STATUS_META[item.status];
                    const isSelected = selectedPatient?.id === item.id;
                    return (
                      <li
                        key={item.id}
                        className={`flex flex-wrap items-center justify-between gap-3 rounded-xl px-2 py-2.5 transition-colors duration-[360ms] ${
                          isSelected ? "bg-coax-primary-tint/55" : "hover:bg-coax-bg/40"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedPatientId(item.id)}
                          className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
                        >
                          <span className="w-11 shrink-0 text-xs font-semibold tabular-nums text-coax-primary">
                            {item.time}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-coax-text">
                              {item.patient}
                            </p>
                            <p className="truncate text-xs text-coax-subtle">
                              {item.treatment} · {item.doctor}
                            </p>
                          </div>
                        </button>
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`coax-apple-badge inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${meta.badge}`}
                          >
                            <span className="h-1.5 w-1.5 rounded-full bg-current" />
                            {meta.label}
                          </span>
                          <button
                            type="button"
                            onClick={() => cycleStatus(item.id)}
                            className="inline-flex min-h-11 cursor-pointer items-center rounded-full border border-coax-border bg-white px-3 py-1 text-[10px] font-semibold text-coax-primary transition-colors hover:bg-coax-primary hover:text-white sm:min-h-7 sm:px-2.5"
                          >
                            {meta.action}
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}

            {activeTab === "patients" && (
              <>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-coax-subtle">
                  Patient Roster
                </p>
                <p className="font-display mt-0.5 text-lg font-semibold text-coax-text">
                  Tap a patient to pin safety alerts
                </p>
                <ul className="mt-4 divide-y divide-coax-border/55">
                  {appts.map((p) => {
                    const isSelected = selectedPatient?.id === p.id;
                    return (
                      <li key={p.id}>
                        <button
                          type="button"
                          onClick={() => setSelectedPatientId(p.id)}
                          className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                            isSelected
                              ? "bg-coax-primary-tint/70"
                              : "hover:bg-coax-bg/40"
                          }`}
                        >
                          <div>
                            <p className="text-sm font-semibold text-coax-text">
                              {p.patient}
                            </p>
                            <p className="text-xs text-coax-subtle">
                              Condition: {p.condition}
                            </p>
                          </div>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                              p.allergy
                                ? "border-coax-danger-border bg-coax-danger-bg text-coax-danger"
                                : "border-coax-success-border bg-coax-success-bg text-coax-success"
                            }`}
                          >
                            {p.allergy ? `Allergy: ${p.allergy}` : "No allergies"}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}

            {activeTab === "schedules" && (
              <>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-coax-subtle">
                  Chair Schedules
                </p>
                <p className="font-display mt-0.5 text-lg font-semibold text-coax-text">
                  Tap any slot to toggle availability
                </p>
                <div className="mt-4 space-y-3">
                  {SCHEDULE_SLOTS.map((row) => (
                    <div
                      key={row.doctor}
                      className="flex flex-wrap items-center justify-between gap-2 border-b border-coax-border/50 pb-3 last:border-b-0 last:pb-0"
                    >
                      <div>
                        <p className="text-xs font-semibold text-coax-text">
                          {row.doctor}
                        </p>
                        <p className="text-[11px] text-coax-subtle">{row.chair}</p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {row.slots.map((slot) => {
                          const key = `${row.doctor}-${slot}`;
                          const isBooked = Boolean(bookedSlots[key]);
                          return (
                            <button
                              key={key}
                              type="button"
                              onClick={() => toggleSlot(key)}
                              className={`inline-flex min-h-11 cursor-pointer items-center rounded-full border px-3 py-1 text-[11px] font-semibold tabular-nums transition-all duration-[350ms] sm:min-h-7 sm:px-2.5 ${
                                isBooked
                                  ? "border-coax-primary bg-coax-primary text-white"
                                  : "border-coax-border bg-white text-coax-muted hover:border-coax-primary"
                              }`}
                            >
                              {slot}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}

            {activeTab === "website" && (
              <div className="flex h-full flex-col justify-between gap-4">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-coax-subtle">
                    Public Clinic Site
                  </p>
                  <p className="font-display mt-0.5 text-lg font-semibold text-coax-text">
                    {clinic.name}
                  </p>
                  <p className="mt-1 font-mono text-xs text-coax-muted">
                    coax.app/site/{clinic.slug}
                  </p>

                  <div className="mt-5 flex items-center justify-between rounded-2xl border border-coax-border/70 bg-coax-bg/45 px-4 py-3">
                    <div>
                      <p className="text-xs font-semibold text-coax-text">
                        Instant online booking
                      </p>
                      <p className="text-[11px] text-coax-subtle">
                        {instantBooking
                          ? "Cleanings confirm automatically"
                          : "All requests wait for approval"}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={instantBooking}
                      onClick={() => setInstantBooking((v) => !v)}
                      className={`relative h-6 w-11 cursor-pointer rounded-full p-0.5 transition-colors duration-[360ms] after:absolute after:-inset-x-1 after:-inset-y-2.5 after:content-[''] sm:after:content-none ${
                        instantBooking ? "bg-coax-primary" : "bg-coax-border-strong"
                      }`}
                    >
                      <span
                        className={`block h-5 w-5 rounded-full bg-white shadow transition-transform duration-[360ms] ${
                          instantBooking ? "translate-x-5" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>
                </div>

                <Link
                  href="/demo"
                  className="coax-glass-btn inline-flex h-11 w-fit items-center gap-2 rounded-full bg-coax-primary px-5 text-xs font-semibold text-white hover:bg-coax-primary-hover sm:h-10"
                >
                  Open live clinic site →
                </Link>
              </div>
            )}
          </div>

          {/* Safety & Chair Flow Summary Strip */}
          <div className="grid gap-2.5 sm:grid-cols-2 lg:col-span-2">
            <div
              className={`rounded-[1.4rem] border p-4 text-left text-xs transition-colors duration-[450ms] ${
                selectedPatient?.allergy
                  ? "border-coax-danger-border bg-coax-danger-bg text-coax-danger"
                  : "border-coax-success-border bg-coax-success-bg text-coax-success"
              }`}
            >
              <div className="flex items-center gap-2 font-semibold">
                <svg
                  className="h-4 w-4 shrink-0"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                >
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 8v4M12 16h.01" />
                </svg>
                {selectedPatient?.allergy ? "Allergy alert pinned" : "No known allergies"}
              </div>
              <p className="mt-1.5 font-semibold text-coax-text">
                {selectedPatient?.patient}
              </p>
              <p className="mt-0.5 leading-relaxed opacity-95">
                {selectedPatient?.allergy
                  ? `${selectedPatient.allergy} · ${selectedPatient.condition}`
                  : selectedPatient?.condition}
              </p>
            </div>

            <div className="flex flex-1 flex-col justify-between rounded-[1.4rem] border border-white/85 bg-white/88 p-4 text-left">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-coax-primary">
                  Chair flow
                </p>
                <p className="font-display mt-1 text-3xl font-semibold tracking-tight tabular-nums text-coax-text">
                  {utilization}%
                </p>
                <p className="mt-1 text-xs text-coax-muted">
                  {completedOrActive}/{appts.length} active · live demo
                </p>
              </div>
              <MotionProgressBar
                percent={utilization}
                tone="primary"
                className="mt-4"
                label="Interactive preview queue utilization"
              />
            </div>
          </div>
        </div>
      </SpatialCard>
    </div>
  );
}
