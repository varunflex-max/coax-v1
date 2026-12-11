import { z } from "zod";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";
import { sendBookingLifecycleEmail } from "@/modules/notifications/service";
import { getClinicAvailableSlots } from "@/modules/scheduling/service";
import { requireClinicPermission } from "@/server/authorization/rbac";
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
  const parsed = createPublicBookingSchema.parse(input);
  const admin = createSupabaseAdminClient();

  const { data: clinic, error: clinicErr } = await admin
    .from("clinics")
    .select("id, name, status, timezone")
    .eq("id", clinicId)
    .is("deleted_at", null)
    .single();

  if (clinicErr || !clinic) {
    throw new AppError("NOT_FOUND", "Clinic not found.");
  }

  if (clinic.status !== "active") {
    throw new AppError("LOCKED", "This clinic is currently unavailable for booking.");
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

  // Find or create clinic-scoped patient record
  const { data: existingPatient } = await admin
    .from("patients")
    .select("id")
    .eq("clinic_id", clinicId)
    .eq("email", parsed.email.toLowerCase())
    .is("deleted_at", null)
    .maybeSingle();

  let patientId = existingPatient?.id as string | undefined;
  if (!patientId) {
    const { data: createdPatient, error: patErr } = await admin
      .from("patients")
      .insert({
        clinic_id: clinicId,
        full_name: parsed.fullName,
        email: parsed.email.toLowerCase(),
        phone: parsed.phone,
      })
      .select("id")
      .single();

    if (patErr || !createdPatient) {
      throw new AppError("INTERNAL_ERROR", "Unable to create patient record.");
    }
    patientId = createdPatient.id as string;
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
    const dateYmd = new Intl.DateTimeFormat("en-CA", {
      timeZone: clinicTz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(startsAt);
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
    .select("*")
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
    dateTimeLabel: startsAt.toUTCString(),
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

  let computedEndsAt: string | undefined;
  if (parsed.startsAt) {
    const nextStart = new Date(parsed.startsAt);
    if (Number.isNaN(nextStart.getTime())) {
      throw new AppError("VALIDATION_ERROR", "Invalid appointment start time.");
    }

    const { data: existingAppt, error: existingErr } = await supabase
      .from("appointments")
      .select("starts_at, ends_at")
      .eq("id", appointmentId)
      .eq("clinic_id", clinicId)
      .single();

    if (existingErr || !existingAppt) {
      throw new AppError("NOT_FOUND", "Appointment not found.");
    }

    const durationMs =
      new Date(existingAppt.ends_at).getTime() -
      new Date(existingAppt.starts_at).getTime();
    computedEndsAt = new Date(
      nextStart.getTime() + Math.max(durationMs, 5 * 60_000),
    ).toISOString();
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
      "*, clinics(name), patients(full_name, email), treatments(name)",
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
    const patient = Array.isArray(data.patients)
      ? data.patients[0]
      : data.patients;
    const clinic = Array.isArray(data.clinics) ? data.clinics[0] : data.clinics;
    const treatment = Array.isArray(data.treatments)
      ? data.treatments[0]
      : data.treatments;

    if (patient?.email) {
      await sendBookingLifecycleEmail({
        to: patient.email,
        clinicName: clinic?.name ?? "Your Dental Clinic",
        patientName: patient.full_name ?? "Patient",
        treatmentName: treatment?.name ?? "Dental Appointment",
        dateTimeLabel: new Date(data.starts_at).toUTCString(),
        event: parsed.status,
      });
    }
  }

  return data;
}
