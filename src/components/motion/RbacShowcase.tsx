"use client";

import * as React from "react";
import { ScrollReveal } from "@/components/ui/Motion";

const ROLES = [
  {
    id: "owner",
    role: "Owner & Manager",
    badge: "Full control",
    tone: "bg-[#123530]/90 text-white border-white/25",
    detail: "Staff, hours, website, treatments, and billing—up to 5 clinics.",
    access: ["Queue", "Patients", "Schedules", "Billing"],
    allowed: [
      "Manage staff codes & roles",
      "Edit website & treatment catalogue",
      "Configure billing & up to 5 clinics",
    ],
    restricted: "Platform-wide admin remains isolated.",
    icon: (
      <svg className="h-4.5 w-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 2l8 4v6c0 5-3.5 9.5-8 10-4.5-.5-8-5-8-10V6z" />
      </svg>
    ),
  },
  {
    id: "reception",
    role: "Front Desk",
    badge: "Operations",
    tone: "bg-[#efe9dc]/85 text-[#123530] border-[#123530]/18",
    detail: "Approvals, check-ins, and registration. Clinical notes stay hidden.",
    access: ["Bookings", "Check-in", "Contacts", "No Notes"],
    allowed: [
      "Approve or reschedule bookings",
      "Check patients in & out",
      "Update contact demographics",
    ],
    restricted: "SOAP clinical visits are hidden in UI and API.",
    icon: (
      <svg className="h-4.5 w-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <path d="M7 9h10M7 13h6" />
      </svg>
    ),
  },
  {
    id: "clinical",
    role: "Dentist & Clinical",
    badge: "Clinical",
    tone: "bg-[#dceae5]/90 text-[#0f332e] border-[#123530]/22",
    detail: "Assigned chairs, full charts, pinned allergies, and SOAP visits.",
    access: ["Schedule", "Charts", "Allergies", "SOAP"],
    allowed: [
      "View assigned dentist schedule",
      "Read pinned allergy & safety alerts",
      "Author & sign SOAP visit notes",
    ],
    restricted: "Subscription billing and owner-only settings hidden.",
    icon: (
      <svg className="h-4.5 w-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 6v12M6 12h12" />
      </svg>
    ),
  },
] as const;

export function RbacShowcase() {
  const [activeId, setActiveId] = React.useState<string>("owner");
  const active = ROLES.find((r) => r.id === activeId) ?? ROLES[0];

  return (
    <div className="grid gap-4 lg:grid-cols-12 lg:items-stretch">
      <ScrollReveal delayMs={40} className="lg:col-span-5">
        <div className="coax-obsidian-panel coax-smooth-pop flex h-full flex-col justify-between rounded-2xl border border-white/15 p-5 sm:p-6">
          <div>
            <p className="text-xs font-medium tracking-wide text-[#c8dcd4]">
              Privacy by default
            </p>
            <h2 className="font-sans mt-2 text-2xl font-medium leading-[1.14] tracking-[-0.025em] text-white sm:text-[1.85rem]">
              Right screen, right role.
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-coax-on-primary-muted sm:text-[13px]">
              Click a role card to inspect its exact access boundary.
            </p>
          </div>

          <div
            key={active.id}
            className="coax-price-swap mt-5 space-y-1.5 border-t border-white/20 pt-4 text-xs text-white/90"
          >
            <p className="font-sans text-[13px] font-medium text-white">
              {active.role}
            </p>
            {active.allowed.map((line) => (
              <div key={line} className="flex items-center gap-2">
                <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#9ee0bf]" />
                <span className="font-medium">{line}</span>
              </div>
            ))}
            <p className="pt-1.5 text-[11px] text-coax-on-primary-muted">{active.restricted}</p>
          </div>
        </div>
      </ScrollReveal>

      <div className="grid gap-3 lg:col-span-7">
        {ROLES.map((note, idx) => {
          const isActive = note.id === activeId;
          return (
            <ScrollReveal key={note.id} delayMs={idx * 100}>
              <button
                type="button"
                onClick={() => setActiveId(note.id)}
                aria-pressed={isActive}
                className={`coax-glass-card coax-smooth-pop flex w-full cursor-pointer flex-col justify-between gap-3 rounded-2xl border p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary sm:flex-row sm:items-center sm:p-5 ${
                  isActive
                    ? "border-coax-primary/50 ring-1 ring-coax-primary/25"
                    : "border-white/75"
                }`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
                      isActive
                        ? "bg-coax-primary text-white"
                        : "coax-glass-icon text-coax-primary"
                    }`}
                  >
                    {note.icon}
                  </div>
                  <div>
                    <span
                      className={`coax-apple-badge inline-flex w-fit items-center rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${note.tone}`}
                    >
                      {note.badge}
                    </span>
                    <h3 className="font-sans mt-1.5 text-[15px] font-semibold text-coax-text">
                      {note.role}
                    </h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-coax-muted">
                      {note.detail}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap gap-1 sm:max-w-[12rem] sm:justify-end">
                  {note.access.map((tag) => (
                    <span
                      key={tag}
                      className="coax-apple-badge whitespace-nowrap rounded-full border border-white/75 bg-white/65 px-2 py-0.5 text-[10px] font-semibold text-coax-primary"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </button>
            </ScrollReveal>
          );
        })}
      </div>
    </div>
  );
}
