import type { BadgeTone } from "@/components/ui/Primitives";

/**
 * Single source of truth for how appointment statuses are shown to staff.
 * Every admin screen that renders an appointment must use this so the same
 * status never appears with a different label or colour in two places.
 */
const APPOINTMENT_STATUS_LABEL: Record<string, string> = {
  requested: "Awaiting approval",
  confirmed: "Confirmed",
  checked_in: "Checked in",
  in_progress: "In progress",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "No show",
  rescheduled: "Rescheduled",
};

const APPOINTMENT_STATUS_TONE: Record<string, BadgeTone> = {
  requested: "warning",
  confirmed: "success",
  checked_in: "info",
  in_progress: "info",
  completed: "neutral",
  cancelled: "danger",
  no_show: "danger",
  rescheduled: "info",
};

export function appointmentStatusLabel(status: string): string {
  return APPOINTMENT_STATUS_LABEL[status] ?? status.replace(/_/g, " ");
}

export function appointmentStatusTone(status: string): BadgeTone {
  return APPOINTMENT_STATUS_TONE[status] ?? "neutral";
}

/** Statuses the front desk can still act on. */
export function isOpenAppointmentStatus(status: string): boolean {
  return status !== "cancelled" && status !== "completed" && status !== "no_show";
}

/** Extracts a display name from a Supabase relation (object or 1-element array). */
export function relationName(value: unknown, fallback: string): string {
  const obj = Array.isArray(value) ? value[0] : value;
  const rec = obj as { full_name?: string; name?: string } | undefined;
  return rec?.full_name || rec?.name || fallback;
}
