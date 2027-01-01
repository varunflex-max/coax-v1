import { createHash } from "node:crypto";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { sendBookingLifecycleEmail } from "@/modules/notifications/service";
import { formatClinicDateTimeLabel } from "@/lib/time/clinic-time";
import {
  requireClinicPermission,
} from "@/server/authorization/rbac";
import { AppError } from "@/server/errors/app-error";
import { checkRateLimit } from "@/server/rate-limit/limiter";

/**
 * Strips every non-digit character from a phone number so that formatting
 * differences ("+1 (555) 010-2030" vs "+15550102030") compare equal.
 * Comparison is on the full digit string, so a missing country code is a
 * different number, not a formatting difference.
 */
export function normalizePhoneDigits(phone: string | null | undefined): string {
  return (phone ?? "").replace(/\D+/g, "");
}

/**
 * Two phone numbers count as the same patient for public booking only when
 * both normalize to the same non-empty digit string. An email match alone
 * must never be enough to link an existing patient record.
 */
export function phonesMatchForPublicBooking(
  inputPhone: string | null | undefined,
  storedPhone: string | null | undefined,
): boolean {
  const inputDigits = normalizePhoneDigits(inputPhone);
  return inputDigits.length > 0 && inputDigits === normalizePhoneDigits(storedPhone);
}

/**
 * Rate-limit key for the per-email booking abuse guard. The submitted email
 * is hashed (sha256) so the key never contains the raw address.
 */
export function publicBookingEmailRateLimitKey(
  clinicId: string,
  email: string,
): string {
  const emailHash = createHash("sha256").update(email.toLowerCase()).digest("hex");
  return `booking:email:${clinicId}:${emailHash}`;
}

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
 * Uses atomic RPC book_appointment to eliminate orphan patient rows and
 * enforce all validation in a single transaction.
 */
export async function createPublicClinicBooking(
  clinicId: string,
  input: unknown,
  rateLimitKey = "public-booking",
) {
  await checkRateLimit(`booking:${clinicId}:${rateLimitKey}`, 15, 60_000);
  const parsed = createPublicBookingSchema.parse(input);
  // Per-email abuse guard (email bombing / email-only record linking).
  await checkRateLimit(
    publicBookingEmailRateLimitKey(clinicId, parsed.email),
    5,
    900_000,
  );
  await checkRateLimit(`booking:clinic:${clinicId}`, 60, 60_000);
  const admin = createSupabaseAdminClient();

  const { data: clinic, error: clinicErr } = await admin
    .from("clinics")
    .select("id, name, timezone")
    .eq("id", clinicId)
    .eq("status", "active")
    .is("deleted_at", null)
    .single();

  if (clinicErr || !clinic) {
    throw new AppError("NOT_FOUND", "Clinic not found.");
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

  // Validate dentist if provided (RPC will also check, but we fail fast for UX)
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

  // Call atomic RPC — handles patient upsert, appointment insert, validation,
  // phone-match, rate-limiting, audit logging atomically
  const { data: rpcResult, error: rpcErr } = await admin.rpc(
    "book_appointment",
    {
      p_clinic_id: clinicId,
      p_treatment_id: parsed.treatmentId,
      p_dentist_membership_id: parsed.dentistMembershipId ?? null,
      p_starts_at: parsed.startsAt,
      p_full_name: parsed.fullName,
      p_email: parsed.email.toLowerCase(),
      p_phone: parsed.phone,
      p_patient_notes: parsed.patientNotes ?? null,
      p_booking_type: treatment.is_instant_bookable ? "instant" : "approval",
      p_rate_limit_key: rateLimitKey,
    },
  );

  if (rpcErr) {
    if (rpcErr.code === "23P01") {
      throw new AppError(
        "CONFLICT",
        "This time slot was just booked. Please choose another available time.",
      );
    }
    const msg = rpcErr.message ?? "Unable to create appointment.";
    if (msg.startsWith("CONFLICT:")) {
      throw new AppError("CONFLICT", msg.replace("CONFLICT: ", ""));
    }
    if (msg.startsWith("VALIDATION_ERROR:")) {
      throw new AppError("VALIDATION_ERROR", msg.replace("VALIDATION_ERROR: ", ""));
    }
    if (msg.startsWith("NOT_FOUND:")) {
      throw new AppError("NOT_FOUND", msg.replace("NOT_FOUND: ", ""));
    }
    if (msg.startsWith("LOCKED:")) {
      throw new AppError("LOCKED", msg.replace("LOCKED: ", ""));
    }
    if (msg.startsWith("FORBIDDEN:")) {
      throw new AppError("FORBIDDEN", msg.replace("FORBIDDEN: ", ""));
    }
    throw new AppError("INTERNAL_ERROR", msg);
  }

  if (!rpcResult || rpcResult.length === 0) {
    throw new AppError("INTERNAL_ERROR", "Booking succeeded but no appointment returned.");
  }

  const appointment = rpcResult[0];

  // Send confirmation email (RPC already recorded audit log)
  await sendBookingLifecycleEmail({
    to: parsed.email.toLowerCase(),
    clinicName: clinic.name ?? "Your Dental Clinic",
    patientName: parsed.fullName,
    treatmentName: treatment.name,
    dateTimeLabel: formatClinicDateTimeLabel(
      appointment.starts_at,
      clinic.timezone as string | undefined,
    ),
    event: treatment.is_instant_bookable ? "confirmed" : "requested",
  });

  return {
    id: appointment.appointment_id,
    booking_type: appointment.booking_type,
    starts_at: appointment.starts_at,
    ends_at: appointment.ends_at,
    status: appointment.status,
    created_at: new Date().toISOString(), // RPC doesn't return created_at; approximate
  };
}

export async function updateClinicAppointmentStatus(
  clinicId: string,
  appointmentId: string,
  input: unknown,
) {
  const parsed = updateAppointmentStatusSchema.parse(input);
  const ctx = await requireClinicPermission(clinicId, "appointments:write");
  const admin = createSupabaseAdminClient();

  if (parsed.dentistMembershipId) {
    const { data: dentist, error: dentistErr } = await admin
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

  // Call atomic RPC — handles status transition validation, dentist availability
  // re-check, optimistic locking, reminder_sent_at reset, audit logging atomically
  const { data: rpcResult, error: rpcErr } = await admin.rpc(
    "reschedule_appointment",
    {
      p_clinic_id: clinicId,
      p_appointment_id: appointmentId,
      p_new_starts_at: parsed.startsAt ?? null,
      p_new_dentist_membership_id: parsed.dentistMembershipId ?? null,
      p_new_status: parsed.status ?? null,
      p_cancellation_reason: parsed.cancellationReason ?? null,
      p_actor_user_id: ctx.user.id,
    },
  );

  if (rpcErr) {
    if (rpcErr.code === "23P01") {
      throw new AppError(
        "CONFLICT",
        "Selected dentist already has an overlapping appointment at that time.",
      );
    }
    const msg = rpcErr.message ?? "Unable to update appointment.";
    if (msg.startsWith("CONFLICT:")) {
      throw new AppError("CONFLICT", msg.replace("CONFLICT: ", ""));
    }
    if (msg.startsWith("VALIDATION_ERROR:")) {
      throw new AppError("VALIDATION_ERROR", msg.replace("VALIDATION_ERROR: ", ""));
    }
    if (msg.startsWith("NOT_FOUND:")) {
      throw new AppError("NOT_FOUND", msg.replace("NOT_FOUND: ", ""));
    }
    if (msg.startsWith("LOCKED:")) {
      throw new AppError("LOCKED", msg.replace("LOCKED: ", ""));
    }
    if (msg.startsWith("FORBIDDEN:")) {
      throw new AppError("FORBIDDEN", msg.replace("FORBIDDEN: ", ""));
    }
    throw new AppError("INTERNAL_ERROR", msg);
  }

  if (!rpcResult || rpcResult.length === 0) {
    throw new AppError("INTERNAL_ERROR", "Appointment updated but no data returned.");
  }

  const appointment = rpcResult[0];

  // Send notification email if status changed to confirmed, cancelled, or rescheduled
  if (
    parsed.status === "confirmed" ||
    parsed.status === "cancelled" ||
    parsed.status === "rescheduled"
  ) {
    if (appointment.patient_email) {
      await sendBookingLifecycleEmail({
        to: appointment.patient_email,
        clinicName: appointment.clinic_name ?? "Your Dental Clinic",
        patientName: appointment.patient_full_name ?? "Patient",
        treatmentName: appointment.treatment_name ?? "Dental Appointment",
        dateTimeLabel: formatClinicDateTimeLabel(
          appointment.starts_at,
          appointment.clinic_timezone,
        ),
        event: parsed.status,
      });
    }
  }

  // Return shape compatible with existing callers
  return {
    id: appointment.appointment_id,
    patient_id: appointment.patient_id,
    treatment_id: appointment.treatment_id,
    dentist_membership_id: appointment.dentist_membership_id,
    booking_type: appointment.booking_type,
    starts_at: appointment.starts_at,
    ends_at: appointment.ends_at,
    status: appointment.status,
    patient_notes: appointment.patient_notes,
    cancellation_reason: appointment.cancellation_reason,
    clinics: { name: appointment.clinic_name, timezone: appointment.clinic_timezone },
    patients: { full_name: appointment.patient_full_name, email: appointment.patient_email },
    treatments: { name: appointment.treatment_name },
  };
}
