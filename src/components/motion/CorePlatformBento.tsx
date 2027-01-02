"use client";

import * as React from "react";
import Link from "next/link";
import { ScrollReveal } from "@/components/ui/Motion";

const SAFETY_SAMPLES = [
  { label: "Penicillin allergy · Asthma", tone: "text-[#ffb8c8]" },
  { label: "Latex sensitivity · Mild", tone: "text-[#f6d496]" },
  { label: "No known allergies recorded", tone: "text-[#9ee0bf]" },
] as const;

const ISOLATION_DETAILS: Record<string, string> = {
  "Row-level isolation":
    "Database policies ensure clinic A can never query clinic B records.",
  "Role-gated APIs":
    "Every endpoint verifies clinic membership and role before returning data.",
  "Instant switching":
    "Jump between up to 5 clinics from one owner header with zero re-login.",
};

export function CorePlatformBento() {
  const [counts, setCounts] = React.useState({
    pending: 4,
    checkedIn: 11,
    completed: 9,
  });
  const [safetyIndex, setSafetyIndex] = React.useState(0);
  const [copied, setCopied] = React.useState(false);
  const [activeIsolation, setActiveIsolation] = React.useState<string>(
    "Row-level isolation",
  );

  function advanceFromPending() {
    setCounts((c) =>
      c.pending > 0
        ? { ...c, pending: c.pending - 1, checkedIn: c.checkedIn + 1 }
        : c,
    );
  }

  function advanceFromCheckedIn() {
    setCounts((c) =>
      c.checkedIn > 0
        ? { ...c, checkedIn: c.checkedIn - 1, completed: c.completed + 1 }
        : c,
    );
  }

  function resetQueue() {
    setCounts({ pending: 4, checkedIn: 11, completed: 9 });
  }

  async function handleCopyLink() {
    const url =
      typeof window !== "undefined"
        ? `${window.location.origin}/demo`
        : "https://coax.app/demo";
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  const safety = SAFETY_SAMPLES[safetyIndex] ?? SAFETY_SAMPLES[0];
  const isDirty =
    counts.pending !== 4 || counts.checkedIn !== 11 || counts.completed !== 9;

  return (
    <div className="mt-7 grid gap-3.5 md:grid-cols-2 lg:grid-cols-12 lg:gap-4">
      {/* Tile 1 (7 cols): Daily Booking Queue — compact counters */}
      <ScrollReveal delayMs={40} className="lg:col-span-7">
        <article className="coax-glass-card-dark coax-smooth-pop flex h-full flex-col justify-between rounded-2xl border p-5 text-white sm:p-6">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="coax-glass-icon-dark flex h-12 w-12 items-center justify-center rounded-2xl text-[#d7e8e2]">
                <svg
                  className="h-5 w-5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="3" y="4" width="18" height="18" rx="2" />
                  <path d="M16 2v4M8 2v4M3 10h18" />
                </svg>
              </div>
              <div className="flex items-center gap-2">
                {isDirty && (
                  <button
                    type="button"
                    onClick={resetQueue}
                    className="inline-flex min-h-11 cursor-pointer items-center rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-medium text-coax-on-dark-muted sm:min-h-7 sm:px-2.5"
                  >
                    Reset
                  </button>
                )}
                <span className="coax-apple-badge rounded-full border border-white/24 bg-white/12 px-3 py-1 text-[11px] font-medium text-white/95 tabular-nums">
                  01 · Front Desk
                </span>
              </div>
            </div>
            <h3 className="font-sans mt-4 text-lg font-medium tracking-[-0.015em] text-white sm:text-xl">
              One queue for the whole day
            </h3>
            <p className="mt-1.5 max-w-lg text-xs leading-relaxed text-coax-on-dark-muted sm:text-[13px]">
              Tap Pending or Checked In to move a patient forward.
            </p>
          </div>
          <div className="mt-5 grid grid-cols-3 gap-2 border-t border-white/16 pt-4 sm:gap-3">
            <button
              type="button"
              onClick={advanceFromPending}
              className="flex min-h-11 cursor-pointer flex-col justify-between rounded-2xl border border-white/10 bg-white/5 px-2.5 py-2.5 text-left transition-colors hover:bg-white/12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 sm:px-3"
            >
              <p className="text-[11px] font-medium leading-tight text-coax-on-dark-muted sm:text-xs">
                Pending
              </p>
              <p className="font-sans mt-2 text-2xl font-medium text-[#f6d496] tabular-nums sm:text-3xl">
                {String(counts.pending).padStart(2, "0")}
              </p>
            </button>
            <button
              type="button"
              onClick={advanceFromCheckedIn}
              className="flex min-h-11 cursor-pointer flex-col justify-between rounded-2xl border border-white/10 bg-white/5 px-2.5 py-2.5 text-left transition-colors hover:bg-white/12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 sm:px-3"
            >
              <p className="text-[11px] font-medium leading-tight text-coax-on-dark-muted sm:text-xs">
                Checked In
              </p>
              <p className="font-sans mt-2 text-2xl font-medium text-[#9ee0bf] tabular-nums sm:text-3xl">
                {String(counts.checkedIn).padStart(2, "0")}
              </p>
            </button>
            <Link
              href="/onboarding/owner"
              className="flex min-h-11 flex-col justify-between rounded-2xl border border-white/10 bg-white/5 px-2.5 py-2.5 text-left transition-colors hover:bg-white/12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 sm:px-3"
            >
              <p className="whitespace-nowrap text-[11px] font-medium leading-tight text-coax-on-dark-muted sm:text-xs">
                Done →
              </p>
              <p className="font-sans mt-2 text-2xl font-medium text-[#d4e8e0] tabular-nums sm:text-3xl">
                {String(counts.completed).padStart(2, "0")}
              </p>
            </Link>
          </div>
        </article>
      </ScrollReveal>

      {/* Tile 2 (5 cols): Safety-first Charts — compact */}
      <ScrollReveal delayMs={120} className="lg:col-span-5">
        <article className="coax-glass-card-dark coax-smooth-pop flex h-full flex-col justify-between rounded-2xl border p-5 text-white sm:p-6">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="coax-glass-icon-dark flex h-12 w-12 items-center justify-center rounded-2xl text-[#d7e8e2]">
                <svg
                  className="h-5 w-5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  <path d="M12 8v4M12 16h.01" />
                </svg>
              </div>
              <span className="coax-apple-badge rounded-full border border-white/24 bg-white/12 px-3 py-1 text-[11px] font-medium text-white/95 tabular-nums">
                02 · Safety
              </span>
            </div>
            <h3 className="font-sans mt-4 text-lg font-medium tracking-[-0.015em] text-white sm:text-xl">
              Allergies never hide
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-coax-on-dark-muted sm:text-[13px]">
              Medical warnings stay pinned above every chart tab.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              setSafetyIndex((i) => (i + 1) % SAFETY_SAMPLES.length)
            }
            className={`mt-5 flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 border-t border-white/16 pt-4 text-left text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 sm:min-h-0 ${safety.tone}`}
          >
            <span className="flex items-center gap-2">
              <svg
                aria-hidden="true"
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
              <span>{safety.label}</span>
            </span>
            <span className="shrink-0 text-coax-on-dark-muted">Next →</span>
          </button>
        </article>
      </ScrollReveal>

      {/* Tile 3 (5 cols): Branded Booking Site — compact */}
      <ScrollReveal delayMs={200} className="lg:col-span-5">
        <article className="coax-glass-card-dark coax-smooth-pop flex h-full flex-col justify-between rounded-2xl border p-5 text-white sm:p-6">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="coax-glass-icon-dark flex h-12 w-12 items-center justify-center rounded-2xl text-[#d7e8e2]">
                <svg
                  className="h-5 w-5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="9" />
                  <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
                </svg>
              </div>
              <span className="coax-apple-badge rounded-full border border-white/24 bg-white/12 px-3 py-1 text-[11px] font-medium text-white/95 tabular-nums">
                03 · Growth
              </span>
            </div>
            <h3 className="font-sans mt-4 text-lg font-medium tracking-[-0.015em] text-white sm:text-xl">
              Patients book after hours
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-coax-on-dark-muted sm:text-[13px]">
              Your own site with live treatments and instant slots.
            </p>
          </div>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2.5 border-t border-white/16 pt-4 text-xs">
            <Link
              href="/demo"
              className="font-mono font-medium text-coax-on-dark-muted underline decoration-white/30 underline-offset-4"
            >
              coax.app/demo
            </Link>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-medium text-white/90 sm:min-h-7 sm:min-w-0 sm:px-2.5"
              >
                {copied ? "Copied" : "Copy"}
              </button>
              <Link
                href="/demo"
                className="inline-flex min-h-11 items-center font-semibold text-[#9ee0bf] sm:min-h-0"
              >
                Live →
              </Link>
            </div>
          </div>
        </article>
      </ScrollReveal>

      {/* Tile 4 (7 cols): Multi-Clinic Isolation — compact */}
      <ScrollReveal delayMs={260} className="lg:col-span-7">
        <article className="coax-glass-card-dark coax-smooth-pop flex h-full flex-col justify-between rounded-2xl border p-5 text-white sm:p-6">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="coax-glass-icon-dark flex h-12 w-12 items-center justify-center rounded-2xl text-[#d7e8e2]">
                <svg
                  aria-hidden="true"
                  className="h-5 w-5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="3" y="11" width="18" height="10" rx="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
              </div>
              <span className="coax-apple-badge rounded-full border border-white/24 bg-white/12 px-3 py-1 text-[11px] font-medium text-white/95 tabular-nums">
                04 · Multi-Clinic
              </span>
            </div>
            <h3 className="font-sans mt-4 text-lg font-medium tracking-[-0.015em] text-white sm:text-xl">
              Five clinics, zero crossover
            </h3>
            <p className="mt-1.5 max-w-lg text-xs leading-relaxed text-coax-on-dark-muted sm:text-[13px]">
              {ISOLATION_DETAILS[activeIsolation]}
            </p>
          </div>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2.5 border-t border-white/16 pt-4">
            <div className="flex flex-wrap gap-2">
              {Object.keys(ISOLATION_DETAILS).map((pill) => {
                const isActive = pill === activeIsolation;
                return (
                  <button
                    key={pill}
                    type="button"
                    onClick={() => setActiveIsolation(pill)}
                    className={`coax-apple-badge inline-flex min-h-11 cursor-pointer items-center rounded-full border px-3.5 py-1 text-[11px] font-medium transition-colors sm:min-h-8 ${
                      isActive
                        ? "border-white/75 bg-white text-[#123530]"
                        : "border-white/24 bg-white/12 text-white/95 hover:bg-white/20"
                    }`}
                  >
                    {pill}
                  </button>
                );
              })}
            </div>
            <Link
              href="/onboarding/owner"
              className="inline-flex min-h-11 items-center text-xs font-semibold text-[#9ee0bf] sm:min-h-0"
            >
              Add clinic →
            </Link>
          </div>
        </article>
      </ScrollReveal>
    </div>
  );
}
