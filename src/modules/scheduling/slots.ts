export interface TimeWindow {
  startMinutes: number; // minutes from 00:00 in clinic local time
  endMinutes: number;
}

export interface AvailableSlot {
  startMinutes: number;
  endMinutes: number;
  label: string;
}

export function formatMinutesAsTimeLabel(totalMinutes: number): string {
  const hours24 = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  const period = hours24 >= 12 ? "PM" : "AM";
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${String(hours12).padStart(2, "0")}:${String(mins).padStart(2, "0")} ${period}`;
}

export function overlaps(a: TimeWindow, b: TimeWindow): boolean {
  return a.startMinutes < b.endMinutes && b.startMinutes < a.endMinutes;
}

/** True when `inner` lies entirely within `outer` (inclusive boundaries). */
export function windowContains(outer: TimeWindow, inner: TimeWindow): boolean {
  return (
    inner.startMinutes >= outer.startMinutes &&
    inner.endMinutes <= outer.endMinutes
  );
}

/**
 * Pure server-side availability slot calculator.
 * Subtracts approved leave/breaks and existing active appointments from working hours.
 */
export function computeAvailableSlots(params: {
  workingWindow: TimeWindow | null;
  durationMinutes: number;
  blockedWindows: readonly TimeWindow[];
  stepMinutes?: number;
}): AvailableSlot[] {
  const { workingWindow, durationMinutes, blockedWindows } = params;
  const step = params.stepMinutes ?? durationMinutes;

  if (!workingWindow || durationMinutes <= 0 || step <= 0) {
    return [];
  }

  const slots: AvailableSlot[] = [];
  for (
    let start = workingWindow.startMinutes;
    start + durationMinutes <= workingWindow.endMinutes;
    start += step
  ) {
    const candidate: TimeWindow = {
      startMinutes: start,
      endMinutes: start + durationMinutes,
    };

    const hasConflict = blockedWindows.some((blocked) =>
      overlaps(candidate, blocked),
    );

    if (!hasConflict) {
      slots.push({
        startMinutes: candidate.startMinutes,
        endMinutes: candidate.endMinutes,
        label: formatMinutesAsTimeLabel(candidate.startMinutes),
      });
    }
  }

  return slots;
}
