/**
 * Clinic-local time helpers shared by the booking UI and server scheduling.
 * All clinic timezone math goes through `clinicLocalToUtc` so the browser,
 * API routes, and email labels never re-derive offset rules ad hoc.
 */

/**
 * Converts a clinic-local calendar date + minutes from midnight into a UTC
 * instant. Falls back to treating the input as UTC when the timezone is
 * unknown or the runtime lacks Intl timezone data.
 */
export function clinicLocalToUtc(
  dateYmd: string,
  minutesFromMidnight: number,
  timeZone?: string | null,
): Date {
  const [y, m, d] = dateYmd.split("-").map(Number);
  const naiveUtc = Date.UTC(
    y ?? 1970,
    (m ?? 1) - 1,
    d ?? 1,
    Math.floor(minutesFromMidnight / 60),
    minutesFromMidnight % 60,
    0,
    0,
  );

  if (!timeZone) {
    return new Date(naiveUtc);
  }

  try {
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });
    const parts = formatter.formatToParts(new Date(naiveUtc));
    const get = (type: string) =>
      Number(parts.find((p) => p.type === type)?.value ?? 0);
    const renderedAsUtc = Date.UTC(
      get("year"),
      get("month") - 1,
      get("day"),
      get("hour") === 24 ? 0 : get("hour"),
      get("minute"),
      get("second"),
    );
    const offsetMs = renderedAsUtc - naiveUtc;
    return new Date(naiveUtc - offsetMs);
  } catch {
    return new Date(naiveUtc);
  }
}

/**
 * Converts a clinic-local calendar date + minutes-from-midnight into a UTC
 * ISO string, using the same shared converter as server-side scheduling.
 */
export function clinicLocalToUtcIso(
  dateYmd: string,
  minutesFromMidnight: number,
  timeZone?: string | null,
): string {
  return clinicLocalToUtc(dateYmd, minutesFromMidnight, timeZone).toISOString();
}

export function formatClinicDateYmd(date: Date, timeZone?: string | null): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timeZone || "UTC",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/**
 * Formats an instant for human-facing email copy in the clinic's timezone.
 * Falls back to the unambiguous UTC representation when the timezone is
 * invalid or unsupported.
 */
export function formatClinicDateTimeLabel(
  iso: string,
  timeZone?: string | null,
): string {
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: timeZone || "UTC",
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toUTCString();
  }
}
