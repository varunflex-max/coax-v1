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
  // Normalized pseudo-UTC instant for the requested clinic wall clock. Handles
  // day-boundary rollovers such as 24:00 -> next day 00:00.
  const targetMs = Date.UTC(
    y ?? 1970,
    (m ?? 1) - 1,
    d ?? 1,
    Math.floor(minutesFromMidnight / 60),
    minutesFromMidnight % 60,
    0,
    0,
  );

  if (!timeZone) {
    return new Date(targetMs);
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

    const localPartsAt = (instantMs: number) => {
      const parts = formatter.formatToParts(new Date(instantMs));
      const get = (type: string) =>
        Number(parts.find((p) => p.type === type)?.value ?? 0);
      const hour = get("hour") === 24 ? 0 : get("hour");
      return {
        year: get("year"),
        month: get("month"),
        day: get("day"),
        hour,
        minute: get("minute"),
        second: get("second"),
      };
    };

    const offsetAt = (instantMs: number) => {
      const p = localPartsAt(instantMs);
      const renderedAsUtc = Date.UTC(
        p.year,
        p.month - 1,
        p.day,
        p.hour,
        p.minute,
        p.second,
      );
      return renderedAsUtc - instantMs;
    };

    // Requested wall-clock components (pseudo-UTC fields of targetMs).
    const targetDate = new Date(targetMs);
    const targetParts = {
      year: targetDate.getUTCFullYear(),
      month: targetDate.getUTCMonth() + 1,
      day: targetDate.getUTCDate(),
      hour: targetDate.getUTCHours(),
      minute: targetDate.getUTCMinutes(),
    };
    // Probe offsets a day either side so both the pre- and post-transition
    // offsets are considered for instants near a DST change.
    const probeOffsets = [
      offsetAt(targetMs - 86_400_000),
      offsetAt(targetMs + 86_400_000),
    ];
    const uniqueOffsets = Array.from(new Set(probeOffsets));

    const validCandidates: number[] = [];
    for (const offset of uniqueOffsets) {
      const candidateMs = targetMs - offset;
      const p = localPartsAt(candidateMs);
      if (
        p.year === targetParts.year &&
        p.month === targetParts.month &&
        p.day === targetParts.day &&
        p.hour === targetParts.hour &&
        p.minute === targetParts.minute
      ) {
        validCandidates.push(candidateMs);
      }
    }

    if (validCandidates.length > 0) {
      // Deterministic choice for ambiguous fall-back times: earliest instant.
      return new Date(Math.min(...validCandidates));
    }

    // Nonexistent spring-forward gap time: apply the pre-transition offset so
    // the wall time shifts forward by the DST gap (e.g. 02:30 -> 03:30).
    return new Date(targetMs - (probeOffsets[0] ?? 0));
  } catch {
    return new Date(targetMs);
  }
}

/**
 * Returns the clinic's wall-clock minutes-of-day for a UTC instant, using the
 * clinic timezone. Falls back to UTC when the timezone is unknown/unsupported.
 */
export function clinicLocalMinutesOfDay(
  iso: string,
  timeZone?: string | null,
): number {
  const date = new Date(iso);
  const format = (tz: string) => {
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    const parts = formatter.formatToParts(date);
    const get = (type: string) =>
      Number(parts.find((p) => p.type === type)?.value ?? 0);
    const hour = get("hour") === 24 ? 0 : get("hour");
    return hour * 60 + get("minute");
  };
  if (!timeZone) {
    return date.getUTCHours() * 60 + date.getUTCMinutes();
  }
  try {
    return format(timeZone);
  } catch {
    try {
      return format("UTC");
    } catch {
      return date.getUTCHours() * 60 + date.getUTCMinutes();
    }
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
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timeZone || "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  }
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
