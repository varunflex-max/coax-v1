import { unwrapRelation } from "@/lib/supabase/relations";

type StatusTone = "neutral" | "success" | "warning" | "danger" | "info";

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

const APPOINTMENT_STATUS_TONE: Record<string, StatusTone> = {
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

export function appointmentStatusTone(status: string): StatusTone {
  return APPOINTMENT_STATUS_TONE[status] ?? "neutral";
}

/** Statuses the front desk can still act on. */
export function isOpenAppointmentStatus(status: string): boolean {
  return status !== "cancelled" && status !== "completed" && status !== "no_show";
}

/** Extracts a display name from a Supabase relation (object or 1-element array). */
export function relationName(value: unknown, fallback: string): string {
  const obj = unwrapRelation(value as { full_name?: string; name?: string } | { full_name?: string; name?: string }[] | null | undefined);
  return obj?.full_name || obj?.name || fallback;
}
