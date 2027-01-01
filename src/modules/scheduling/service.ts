import { z } from "zod";
import { fetchSubscriptionLockReason } from "@/server/authorization/rbac";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { unwrapRelation } from "@/lib/supabase/relations";
import {
  clinicLocalMinutesOfDay,
  clinicLocalToUtc,
  formatClinicDateYmd,
} from "@/lib/time/clinic-time";
import {
  computeAvailableSlots,
  windowContains,
  type TimeWindow,
} from "@/modules/scheduling/slots";
import { AppError } from "@/server/errors/app-error";

export const clinicSlotsQuerySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD."),
  treatmentId: z.string().uuid(),
  dentistMembershipId: z.string().uuid().optional(),
});

export interface ComputedClinicSlot {
  dentistMembershipId: string;
  dentistName: string;
  startMinutes: number;
  endMinutes: number;
  startsAt: string;
  endsAt: string;
  label: string;
}

function parseTimeToMinutes(timeStr: string): number {
  const [hh, mm] = timeStr.split(":").map(Number);
  return (hh ?? 0) * 60 + (mm ?? 0);
}

/**
 * Backwards-compatible server name for the shared clinic-local -> UTC
 * converter. The implementation lives in `@/lib/time/clinic-time` so the
 * browser booking flow and server scheduling always agree.
 */
export function clinicLocalMinutesToUtc(
  dateStr: string,
  totalMinutes: number,
  timeZone: string,
): Date {
  return clinicLocalToUtc(dateStr, totalMinutes, timeZone);
}

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function getDayOfWeekInTimeZone(dateStr: string, timeZone: string): number {
  const midDayUtc = clinicLocalMinutesToUtc(dateStr, 12 * 60, timeZone);
  try {
    const weekday = new Intl.DateTimeFormat("en-US", {
      timeZone,
      weekday: "short",
    }).format(midDayUtc);
    return WEEKDAY_INDEX[weekday] ?? 0;
  } catch {
    // Fallback: compute day of week directly in the target timezone
    try {
      const fallback = new Intl.DateTimeFormat("en-US", {
        timeZone,
        weekday: "short",
      }).format(new Date(dateStr + "T12:00:00"));
      return WEEKDAY_INDEX[fallback] ?? 0;
    } catch {
      return 0;
    }
  }
}

export function utcIsoToLocalMinutes(
  iso: string,
  dayStartUtc: Date,
  dayEndUtc: Date,
  timeZone: string,
): number {
  const ts = new Date(iso).getTime();
  if (ts <= dayStartUtc.getTime()) return 0;
  if (ts >= dayEndUtc.getTime()) return 24 * 60;
  // Clinic wall-clock minutes-of-day (not elapsed UTC minutes), so DST
  // transition days (23h/25h) do not shift blocked or candidate windows.
  return clinicLocalMinutesOfDay(new Date(ts).toISOString(), timeZone);
}

/**
 * Authoritative server-side availability calculation backed by PostgreSQL:
 * clinic timezone, active treatment duration, dentist weekly schedules,
 * approved leave/schedule-change requests, and active appointments.
 */
export async function getClinicAvailableSlots(
  clinicId: string,
  input: unknown,
): Promise<{
  clinicId: string;
  date: string;
  timezone: string;
  slots: ComputedClinicSlot[];
}> {
  const parsed = clinicSlotsQuerySchema.parse(input);
  const admin = createSupabaseAdminClient();

  const { data: clinic, error: clinicErr } = await admin
    .from("clinics")
    .select("id, timezone, status, subscription_id")
    .eq("id", clinicId)
    .is("deleted_at", null)
    .maybeSingle();

  if (clinicErr || !clinic) {
    throw new AppError("NOT_FOUND", "Clinic not found.");
  }
  if (clinic.status !== "active") {
    throw new AppError("LOCKED", "Clinic is currently unavailable for booking.");
  }
  if (clinic.subscription_id) {
    const lockReason = await fetchSubscriptionLockReason(
      clinic.subscription_id as string,
    );
    if (lockReason) {
      throw new AppError("LOCKED", "Clinic is currently unavailable for booking.");
    }
  }

  const timeZone = (clinic.timezone as string) || "UTC";

  const { data: treatment, error: trErr } = await admin
    .from("treatments")
    .select("id, duration_minutes, is_active")
    .eq("id", parsed.treatmentId)
    .eq("clinic_id", clinicId)
    .maybeSingle();

  if (trErr || !treatment || !treatment.is_active) {
    throw new AppError("VALIDATION_ERROR", "Selected treatment is unavailable.");
  }

  const dayOfWeek = getDayOfWeekInTimeZone(parsed.date, timeZone);
  const dayStartUtc = clinicLocalMinutesToUtc(parsed.date, 0, timeZone);
  const dayEndUtc = clinicLocalMinutesToUtc(parsed.date, 24 * 60, timeZone);

  let dentistQuery = admin
    .from("clinic_memberships")
    .select("id, profiles!inner(full_name)")
    .eq("clinic_id", clinicId)
    .eq("status", "active")
    .contains("roles", ["dentist"]);

  if (parsed.dentistMembershipId) {
    dentistQuery = dentistQuery.eq("id", parsed.dentistMembershipId);
  }

  const [
    { data: dentists, error: dentistsErr },
    { data: schedules, error: schedulesErr },
    { data: approvedLeave, error: leaveErr },
    { data: appointments, error: appointmentsErr },
  ] = await Promise.all([
    dentistQuery,
    admin
      .from("dentist_schedules")
      .select("dentist_membership_id, start_time, end_time")
      .eq("clinic_id", clinicId)
      .eq("day_of_week", dayOfWeek)
      .eq("is_active", true),
    admin
      .from("schedule_change_requests")
      .select("dentist_membership_id, starts_at, ends_at")
      .eq("clinic_id", clinicId)
      .eq("status", "approved")
      .lt("starts_at", dayEndUtc.toISOString())
      .gt("ends_at", dayStartUtc.toISOString()),
    admin
      .from("appointments")
      .select("dentist_membership_id, starts_at, ends_at")
      .eq("clinic_id", clinicId)
      .in("status", ["confirmed", "checked_in"])
      .lt("starts_at", dayEndUtc.toISOString())
      .gt("ends_at", dayStartUtc.toISOString()),
  ]);

  if (dentistsErr || schedulesErr || leaveErr || appointmentsErr) {
    throw new AppError("INTERNAL_ERROR", "Unable to load clinic availability.");
  }

  const allSlots: ComputedClinicSlot[] = [];

  for (const dentist of dentists ?? []) {
    const schedule = (schedules ?? []).find(
      (s) => s.dentist_membership_id === dentist.id,
    );
    if (!schedule) continue;

    const workingWindow: TimeWindow = {
      startMinutes: parseTimeToMinutes(schedule.start_time as string),
      endMinutes: parseTimeToMinutes(schedule.end_time as string),
    };

    const blockedWindows: TimeWindow[] = [];

    for (const leave of approvedLeave ?? []) {
      if (leave.dentist_membership_id === dentist.id) {
        blockedWindows.push({
          startMinutes: utcIsoToLocalMinutes(leave.starts_at, dayStartUtc, dayEndUtc, timeZone),
          endMinutes: utcIsoToLocalMinutes(leave.ends_at, dayStartUtc, dayEndUtc, timeZone),
        });
      }
    }

    for (const appt of appointments ?? []) {
      if (appt.dentist_membership_id === dentist.id) {
        blockedWindows.push({
          startMinutes: utcIsoToLocalMinutes(appt.starts_at, dayStartUtc, dayEndUtc, timeZone),
          endMinutes: utcIsoToLocalMinutes(appt.ends_at, dayStartUtc, dayEndUtc, timeZone),
        });
      }
    }

    const computed = computeAvailableSlots({
      workingWindow,
      durationMinutes: Number(treatment.duration_minutes),
      blockedWindows,
    });

    const profile = unwrapRelation(dentist.profiles);
    const dentistName = profile?.full_name || "Clinic Dentist";

    for (const slot of computed) {
      allSlots.push({
        dentistMembershipId: dentist.id as string,
        dentistName,
        startMinutes: slot.startMinutes,
        endMinutes: slot.endMinutes,
        startsAt: clinicLocalMinutesToUtc(
          parsed.date,
          slot.startMinutes,
          timeZone,
        ).toISOString(),
        endsAt: clinicLocalMinutesToUtc(
          parsed.date,
          slot.endMinutes,
          timeZone,
        ).toISOString(),
        label: slot.label,
      });
    }
  }

  allSlots.sort((a, b) => a.startMinutes - b.startMinutes);

  return {
    clinicId,
    date: parsed.date,
    timezone: timeZone,
    slots: allSlots,
  };
}

/**
 * Validates one concrete appointment window against a dentist's weekly
 * working hours, approved leave, and existing confirmed appointments.
 *
 * Unlike `getClinicAvailableSlots` (which enumerates grid-aligned bookable
 * slots for the public booking page), this accepts any start time inside
 * working hours. That is what staff approval of an approval-type request and
 * patient-portal rescheduling need: the requested time may not sit on the
 * slot grid, but it must still be inside working hours, off approved leave,
 * and free of a conflicting confirmed appointment.
 */
export async function assertDentistAvailableForWindow(
  clinicId: string,
  params: {
    dentistMembershipId: string;
    startsAt: string;
    endsAt: string;
    /** Appointment being moved/confirmed, so it does not block itself. */
    excludeAppointmentId?: string;
  },
): Promise<void> {
  const admin = createSupabaseAdminClient();
  const startsAt = new Date(params.startsAt);
  const endsAt = new Date(params.endsAt);
  if (
    Number.isNaN(startsAt.getTime()) ||
    Number.isNaN(endsAt.getTime()) ||
    endsAt.getTime() <= startsAt.getTime()
  ) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Appointment end time must be after its start time.",
    );
  }

  const { data: clinic, error: clinicErr } = await admin
    .from("clinics")
    .select("id, timezone, status, subscription_id")
    .eq("id", clinicId)
    .is("deleted_at", null)
    .maybeSingle();
  if (clinicErr || !clinic) {
    throw new AppError("NOT_FOUND", "Clinic not found.");
  }
  if (clinic.status !== "active") {
    throw new AppError("LOCKED", "Clinic is currently unavailable for booking.");
  }
  if (clinic.subscription_id) {
    const lockReason = await fetchSubscriptionLockReason(
      clinic.subscription_id as string,
    );
    if (lockReason) {
      throw new AppError("LOCKED", "Clinic is currently unavailable for booking.");
    }
  }
  const timeZone = (clinic.timezone as string) || "UTC";

  const { data: dentist, error: dentistErr } = await admin
    .from("clinic_memberships")
    .select("id")
    .eq("id", params.dentistMembershipId)
    .eq("clinic_id", clinicId)
    .eq("status", "active")
    .contains("roles", ["dentist"])
    .maybeSingle();
  if (dentistErr || !dentist) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Selected dentist does not belong to this clinic or is inactive.",
    );
  }

  const dateYmd = formatClinicDateYmd(startsAt, timeZone);
  const dayOfWeek = getDayOfWeekInTimeZone(dateYmd, timeZone);
  const dayStartUtc = clinicLocalMinutesToUtc(dateYmd, 0, timeZone);
  const dayEndUtc = clinicLocalMinutesToUtc(dateYmd, 24 * 60, timeZone);

  const candidate: TimeWindow = {
    startMinutes: utcIsoToLocalMinutes(
      startsAt.toISOString(),
      dayStartUtc,
      dayEndUtc,
      timeZone,
    ),
    endMinutes: utcIsoToLocalMinutes(
      endsAt.toISOString(),
      dayStartUtc,
      dayEndUtc,
      timeZone,
    ),
  };
  if (candidate.endMinutes >= 24 * 60 && endsAt.getTime() > dayEndUtc.getTime()) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Appointments cannot run past the end of the clinic day.",
    );
  }

  const { data: schedule } = await admin
    .from("dentist_schedules")
    .select("start_time, end_time")
    .eq("clinic_id", clinicId)
    .eq("dentist_membership_id", params.dentistMembershipId)
    .eq("day_of_week", dayOfWeek)
    .eq("is_active", true)
    .maybeSingle();

  if (!schedule) {
    throw new AppError(
      "CONFLICT",
      "The selected dentist does not work on that day.",
    );
  }

  const workingWindow: TimeWindow = {
    startMinutes: parseTimeToMinutes(schedule.start_time as string),
    endMinutes: parseTimeToMinutes(schedule.end_time as string),
  };
  if (!windowContains(workingWindow, candidate)) {
    throw new AppError(
      "CONFLICT",
      "The selected time is outside the dentist's working hours.",
    );
  }

  const [{ data: approvedLeave }, { data: overlappingAppointments }] =
    await Promise.all([
      admin
        .from("schedule_change_requests")
        .select("starts_at, ends_at")
        .eq("clinic_id", clinicId)
        .eq("dentist_membership_id", params.dentistMembershipId)
        .eq("status", "approved")
        .lt("starts_at", endsAt.toISOString())
        .gt("ends_at", startsAt.toISOString()),
      admin
        .from("appointments")
        .select("id, starts_at, ends_at")
        .eq("clinic_id", clinicId)
        .eq("dentist_membership_id", params.dentistMembershipId)
        .in("status", ["confirmed", "checked_in"])
        .lt("starts_at", endsAt.toISOString())
        .gt("ends_at", startsAt.toISOString()),
    ]);

  if ((approvedLeave ?? []).length > 0) {
    throw new AppError(
      "CONFLICT",
      "The selected dentist is on approved leave at that time.",
    );
  }

  const conflict = (overlappingAppointments ?? []).find(
    (appt) => appt.id !== params.excludeAppointmentId,
  );
  if (conflict) {
    throw new AppError(
      "CONFLICT",
      "The selected dentist already has an appointment at that time.",
    );
  }
}
