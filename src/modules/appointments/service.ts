import { z } from "zod";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";
import { sendBookingLifecycleEmail } from "@/modules/notifications/service";
import { unwrapRelation } from "@/lib/supabase/relations";
import { formatClinicDateTimeLabel, formatClinicDateYmd } from "@/lib/time/clinic-time";
import {
  assertDentistAvailableForWindow,
  getClinicAvailableSlots,
} from "@/modules/scheduling/service";
import {
  fetchSubscriptionLockReason,
  requireClinicPermission,
} from "@/server/authorization/rbac";
import { AppError } from "@/server/errors/app-error";
import { recordClinicAuditEvent } from "@/server/logging/audit";
import { checkRateLimit } from "@/server/rate-limit/limiter";

export const createPublicBookingSchema = z.object({
  treatmentId: z.string().uuid(),
  dentistMembershipId: z.string().uuid().optional(),
  startsAt: z.string().datetime(),
  fullName: z.string().trim().min(2).max(120),
  email: z.string().email(),
  phone: z.string().trim().min(6).max(40),
  patientNotes: z.string().trim().max(500).optional(),
});

export const updateAppointmentStatusSchema = z.object({
  status: z.enum([
    "confirmed",
    "checked_in",
    "completed",
    "cancelled",
    "no_show",
    "rescheduled",
  ]),
  dentistMembershipId: z.string().uuid().optional(),
  startsAt: z.string().datetime().optional(),
  cancellationReason: z.string().trim().max(280).optional(),
});

/**
 * Handles public instant or approval-based booking for an active clinic.
 * Enforces treatment availability and PostgreSQL exclusion constraint (23P01).
 */
export async function createPublicClinicBooking(
  clinicId: string,
  input: unknown,
  rateLimitKey = "public-booking",
) {
  await checkRateLimit(`booking:${clinicId}:${rateLimitKey}`, 15, 60_000);
  await checkRateLimit(`booking:clinic:${clinicId}`, 60, 60_000);
  const parsed = createPublicBookingSchema.parse(input);
  const admin = createSupabaseAdminClient();

  const { data: clinic, error: clinicErr } = await admin
    .from("clinics")
    .select("id, name, status, timezone, subscription_id")
    .eq("id", clinicId)
    .is("deleted_at", null)
    .single();

  if (clinicErr || !clinic) {
    throw new AppError("NOT_FOUND", "Clinic not found.");
  }

  if (clinic.status !== "active") {
    throw new AppError("LOCKED", "This clinic is currently unavailable for booking.");
  }

  if (clinic.subscription_id) {
    const lockReason = await fetchSubscriptionLockReason(clinic.subscription_id);
    if (lockReason) {
      throw new AppError("LOCKED", "This clinic is currently unavailable for booking.");
    }
  }

  const { data: treatment, error: trErr } = await admin
    .from("treatments")
    .select("id, name, duration_minutes, is_instant_bookable, is_active")
    .eq("id", parsed.treatmentId)
    .eq("clinic_id", clinicId)
    .single();

  if (trErr || !treatment || !treatment.is_active) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Selected treatment is unavailable for booking.",
    );
  }

  const startsAt = new Date(parsed.startsAt);
  if (Number.isNaN(startsAt.getTime()) || startsAt.getTime() <= Date.now()) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Appointment start time must be in the future.",
    );
  }
  const endsAt = new Date(
    startsAt.getTime() + Number(treatment.duration_minutes) * 60_000,
  );

  if (parsed.dentistMembershipId) {
    const { data: dentist, error: dentistErr } = await admin
      .from("clinic_memberships")
      .select("id, roles, status")
      .eq("id", parsed.dentistMembershipId)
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
  }

  const isInstant = Boolean(treatment.is_instant_bookable);
  if (isInstant && !parsed.dentistMembershipId) {
    throw new AppError(
      "VALIDATION_ERROR",
      "An eligible dentist must be assigned for instant booking.",
    );
  }

  if (isInstant) {
    const clinicTz = (clinic.timezone as string) || "UTC";
    const dateYmd = formatClinicDateYmd(startsAt, clinicTz);
    const available = await getClinicAvailableSlots(clinicId, {
      treatmentId: parsed.treatmentId,
      date: dateYmd,
      dentistMembershipId: parsed.dentistMembershipId,
    });
    const slotMatch = available.slots.some(
      (s) =>
        s.startsAt === startsAt.toISOString() &&
        s.dentistMembershipId === parsed.dentistMembershipId,
    );
    if (!slotMatch) {
      throw new AppError(
        "CONFLICT",
        "Selected time slot is unavailable or outside dentist working hours.",
      );
    }
  } else if (parsed.dentistMembershipId) {
    // Approval-type requests with a chosen dentist must still land inside
    // working hours, off approved leave, and clear of confirmed bookings.
    // Without this check a requested appointment could be approved into an
    // impossible slot that no later guard would catch.
    await assertDentistAvailableForWindow(clinicId, {
      dentistMembershipId: parsed.dentistMembershipId,
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
    });
  }

  // Find or create the clinic-scoped patient record only after the booking
  // request has passed validation, so rejected bookings never leave orphans.
  const normalizedEmail = parsed.email.toLowerCase();
  const findExistingPatient = async () => {
    const { data } = await admin
      .from("patients")
      .select("id")
      .eq("clinic_id", clinicId)
      .eq("email", normalizedEmail)
      .is("deleted_at", null)
      .maybeSingle();
    return data?.id as string | undefined;
  };

  let patientId = await findExistingPatient();
  if (!patientId) {
    const { data: createdPatient, error: patErr } = await admin
      .from("patients")
      .insert({
        clinic_id: clinicId,
        full_name: parsed.fullName,
        email: normalizedEmail,
        phone: parsed.phone,
      })
      .select("id")
      .single();

    if (patErr?.code === "23505") {
      // Concurrent booking created the same patient row first.
      patientId = await findExistingPatient();
    } else if (patErr || !createdPatient) {
      throw new AppError("INTERNAL_ERROR", "Unable to create patient record.");
    } else {
      patientId = createdPatient.id as string;
    }

    if (!patientId) {
      throw new AppError("INTERNAL_ERROR", "Unable to create patient record.");
    }
  }

  const { data: appointment, error: apptErr } = await admin
    .from("appointments")
    .insert({
      clinic_id: clinicId,
      patient_id: patientId,
      treatment_id: treatment.id,
      dentist_membership_id: parsed.dentistMembershipId ?? null,
      booking_type: isInstant ? "instant" : "approval",
      starts_at: startsAt.toISOString(),
      ends_at: endsAt.toISOString(),
      status: isInstant ? "confirmed" : "requested",
      patient_notes: parsed.patientNotes ?? null,
    })
    .select("id, booking_type, starts_at, ends_at, status, created_at")
    .single();

  if (apptErr) {
    if (apptErr.code === "23P01") {
      throw new AppError(
        "CONFLICT",
        "This time slot was just booked. Please choose another available time.",
      );
    }
    throw new AppError("INTERNAL_ERROR", "Unable to create appointment.");
  }

  await recordClinicAuditEvent(admin, {
    clinicId,
    actorUserId: null,
    action: isInstant ? "appointment.instant_booked" : "appointment.requested",
    entityType: "appointment",
    entityId: appointment.id,
    summary: `${parsed.fullName} ${isInstant ? "booked" : "requested"} ${treatment.name}`,
  });

  await sendBookingLifecycleEmail({
    to: parsed.email.toLowerCase(),
    clinicName: clinic.name ?? "Your Dental Clinic",
    patientName: parsed.fullName,
    treatmentName: treatment.name,
    dateTimeLabel: formatClinicDateTimeLabel(
      startsAt.toISOString(),
      clinic.timezone as string | undefined,
    ),
    event: isInstant ? "confirmed" : "requested",
  });

  return appointment;
}

export async function updateClinicAppointmentStatus(
  clinicId: string,
  appointmentId: string,
  input: unknown,
) {
  const parsed = updateAppointmentStatusSchema.parse(input);
  const ctx = await requireClinicPermission(clinicId, "appointments:write");
  const supabase = await createSupabaseServerClient();

  if (parsed.dentistMembershipId) {
    const { data: dentist, error: dentistErr } = await supabase
      .from("clinic_memberships")
      .select("id")
      .eq("id", parsed.dentistMembershipId)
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
  }

  const { data: existingAppt, error: existingErr } = await supabase
    .from("appointments")
    .select("starts_at, ends_at, status, dentist_membership_id")
    .eq("id", appointmentId)
    .eq("clinic_id", clinicId)
    .single();

  if (existingErr || !existingAppt) {
    throw new AppError("NOT_FOUND", "Appointment not found.");
  }

  // Status state machine: terminal appointments (completed/cancelled/no_show)
  // are final, and a request must be confirmed before check-in/completion.
  // Same-status patches stay allowed so staff can still move a confirmed
  // appointment or reassign its dentist.
  const ALLOWED_TRANSITIONS: Record<string, readonly string[]> = {
    requested: ["confirmed", "cancelled", "no_show", "rescheduled"],
    rescheduled: ["confirmed", "cancelled"],
    confirmed: ["checked_in", "cancelled", "no_show", "rescheduled"],
    checked_in: ["completed", "cancelled"],
    completed: [],
    cancelled: [],
    no_show: [],
  };
  const currentStatus = existingAppt.status as string;
  if (
    parsed.status !== currentStatus &&
    !(ALLOWED_TRANSITIONS[currentStatus] ?? []).includes(parsed.status)
  ) {
    throw new AppError(
      "CONFLICT",
      `An appointment cannot move from "${currentStatus}" to "${parsed.status}".`,
    );
  }

  let computedEndsAt: string | undefined;
  if (parsed.startsAt) {
    const nextStart = new Date(parsed.startsAt);
    if (Number.isNaN(nextStart.getTime())) {
      throw new AppError("VALIDATION_ERROR", "Invalid appointment start time.");
    }

    const durationMs =
      new Date(existingAppt.ends_at).getTime() -
      new Date(existingAppt.starts_at).getTime();
    computedEndsAt = new Date(
      nextStart.getTime() + Math.max(durationMs, 5 * 60_000),
    ).toISOString();
  }

  // Whenever an appointment is confirmed, checked in, moved, or reassigned
  // to a dentist, the resulting window must be workable: inside that
  // dentist's hours, off approved leave, and clear of other confirmed
  // bookings. The PostgreSQL exclusion constraint only covers the last of
  // these, and only once both rows are confirmed.
  const effectiveDentistId =
    parsed.dentistMembershipId ??
    (existingAppt.dentist_membership_id as string | null);
  if (
    effectiveDentistId &&
    (parsed.status === "confirmed" ||
      parsed.status === "checked_in" ||
      parsed.startsAt ||
      parsed.dentistMembershipId)
  ) {
    await assertDentistAvailableForWindow(clinicId, {
      dentistMembershipId: effectiveDentistId,
      startsAt: parsed.startsAt ?? existingAppt.starts_at,
      endsAt: computedEndsAt ?? existingAppt.ends_at,
      excludeAppointmentId: appointmentId,
    });
  }

  const { data, error } = await supabase
    .from("appointments")
    .update({
      status: parsed.status,
      ...(parsed.dentistMembershipId
        ? { dentist_membership_id: parsed.dentistMembershipId }
        : {}),
      ...(parsed.startsAt
        ? { starts_at: parsed.startsAt, ends_at: computedEndsAt }
        : {}),
      ...(parsed.cancellationReason
        ? { cancellation_reason: parsed.cancellationReason }
        : {}),
    })
    .eq("id", appointmentId)
    .eq("clinic_id", clinicId)
    .select(
      "*, clinics(name, timezone), patients(full_name, email), treatments(name)",
    )
    .single();

  if (error) {
    if (error.code === "23P01") {
      throw new AppError(
        "CONFLICT",
        "Selected dentist already has an overlapping appointment at that time.",
      );
    }
    throw new AppError("NOT_FOUND", "Appointment not found.");
  }

  await recordClinicAuditEvent(supabase, {
    clinicId,
    actorUserId: ctx.user.id,
    action: `appointment.${parsed.status}`,
    entityType: "appointment",
    entityId: appointmentId,
    summary: `Appointment status changed to ${parsed.status}`,
  });

  if (
    parsed.status === "confirmed" ||
    parsed.status === "cancelled" ||
    parsed.status === "rescheduled"
  ) {
    const patient = unwrapRelation(data.patients);
    const clinic = unwrapRelation(data.clinics);
    const treatment = unwrapRelation(data.treatments);

    if (patient?.email) {
      await sendBookingLifecycleEmail({
        to: patient.email,
        clinicName: clinic?.name ?? "Your Dental Clinic",
        patientName: patient.full_name ?? "Patient",
        treatmentName: treatment?.name ?? "Dental Appointment",
        dateTimeLabel: formatClinicDateTimeLabel(
          new Date(data.starts_at).toISOString(),
          (clinic as { timezone?: string } | undefined)?.timezone,
        ),
        event: parsed.status,
      });
    }
  }

  return data;
}
