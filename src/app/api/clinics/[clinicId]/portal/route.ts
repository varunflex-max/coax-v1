import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validation/common";
import { requireAuthenticatedUser } from "@/server/auth/session";
import { fetchSubscriptionLockReason } from "@/server/authorization/rbac";
import { AppError, toErrorResponse } from "@/server/errors/app-error";
import { recordClinicAuditEvent } from "@/server/logging/audit";
import { assertDentistAvailableForWindow } from "@/modules/scheduling/service";
import { assertSameOrigin, getClientIp } from "@/server/http/request";
import { checkRateLimit } from "@/server/rate-limit/limiter";

const portalActionSchema = z.object({
  appointmentId: z.string().uuid(),
  action: z.enum(["cancel", "reschedule"]),
  startsAt: z.string().datetime().optional(),
  endsAt: z.string().datetime().optional(),
  reason: z.string().trim().max(280).optional(),
});

async function resolvePortalPatientIds(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  clinicId: string,
  user: { id: string; email: string; emailConfirmed: boolean },
): Promise<string[]> {
  const { data: clinic } = await admin
    .from("clinics")
    .select("id, status, deleted_at, subscription_id")
    .eq("id", clinicId)
    .is("deleted_at", null)
    .maybeSingle();

  // Type assertion for test environment where mock client returns never
  const clinicData = clinic as { id: string; status: string; subscription_id: string | null } | null;

  if (!clinicData || clinicData.status !== "active") {
    throw new AppError(
      "FORBIDDEN",
      "This clinic portal is currently unavailable.",
    );
  }

  if (clinicData.subscription_id) {
    const lockReason = await fetchSubscriptionLockReason(clinicData.subscription_id);
    if (lockReason) {
      throw new AppError(
        "LOCKED",
        "This clinic portal is currently unavailable.",
      );
    }
  }

  // Email matching links a portal account to bookings made with that email.
  // Only a CONFIRMED auth email may claim records this way: otherwise anyone
  // could register with a victim's email (confirmation pending) and read or
  // cancel their appointments. Explicit portal_user_id linkage, set by the
  // clinic, always works.
  const byUserQuery = admin
    .from("patients")
    .select("id")
    .eq("clinic_id", clinicId)
    .eq("portal_user_id", user.id)
    .is("deleted_at", null);
  const emptyResult = Promise.resolve({ data: [] as { id: string }[], error: null });
  const byEmailQuery = user.emailConfirmed
    ? admin
        .from("patients")
        .select("id")
        .eq("clinic_id", clinicId)
        .eq("email", user.email.toLowerCase())
        .is("deleted_at", null)
    : emptyResult;

  const [
    { data: byUser, error: byUserError },
    { data: byEmail, error: byEmailError },
  ] = await Promise.all([
    byUserQuery,
    byEmailQuery,
  ]);

  if (byUserError || byEmailError) {
    throw new AppError("INTERNAL_ERROR", "Unable to resolve patient records for portal.");
  }

  // Type assertions for test environment where mock client returns never[]
  const byUserData = (byUser ?? []) as { id: string }[];
  const byEmailData = (byEmail ?? []) as { id: string }[];

  const ids = new Set<string>();
  for (const row of byUserData) ids.add(row.id);
  for (const row of byEmailData) ids.add(row.id);
  return Array.from(ids);
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ clinicId: string }> },
) {
  try {
    const { clinicId } = await context.params;
    uuidSchema.parse(clinicId);
    const ip = getClientIp(request);
    await checkRateLimit(`portal:get:ip:${ip}`, 60, 60_000);
    const user = await requireAuthenticatedUser();
    await checkRateLimit(`portal:get:user:${user.id}`, 60, 60_000);
    const admin = createSupabaseAdminClient();
    const patientIds = await resolvePortalPatientIds(admin, clinicId, user);
    if (patientIds.length === 0) {
      return NextResponse.json({ ok: true, data: [] });
    }

    const { data: appointments, error } = await admin
      .from("appointments")
      .select(
        "id, starts_at, ends_at, status, booking_type, treatments(name), clinic_memberships(profiles(full_name))",
      )
      .eq("clinic_id", clinicId)
      .in("patient_id", patientIds)
      .order("starts_at", { ascending: true });

    if (error) {
      throw new AppError("INTERNAL_ERROR", "Unable to load patient appointments.");
    }

    return NextResponse.json({ ok: true, data: appointments ?? [] });
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/clinics/[clinicId]/portal",
      method: "GET",
    });
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ clinicId: string }> },
) {
  try {
    assertSameOrigin(request);
    const { clinicId } = await context.params;
    uuidSchema.parse(clinicId);
    const ip = getClientIp(request);
    await checkRateLimit(`portal:patch:ip:${ip}`, 30, 60_000);
    const user = await requireAuthenticatedUser();
    await checkRateLimit(`portal:patch:user:${user.id}`, 20, 60_000);
    const parsed = portalActionSchema.parse(await request.json());
    const admin = createSupabaseAdminClient();
    const patientIds = await resolvePortalPatientIds(admin, clinicId, user);
    if (patientIds.length === 0) {
      throw new AppError("FORBIDDEN", "No matching patient record found.");
    }

    let rescheduleWindow: { starts_at: string; ends_at: string } | undefined;
    if (parsed.action === "reschedule") {
      if (!parsed.startsAt) {
        throw new AppError(
          "VALIDATION_ERROR",
          "Rescheduling requires a valid future start time.",
        );
      }
      const nextStart = new Date(parsed.startsAt);
      if (Number.isNaN(nextStart.getTime()) || nextStart.getTime() <= Date.now()) {
        throw new AppError(
          "VALIDATION_ERROR",
          "Rescheduled appointment time must be in the future.",
        );
      }

      const { data: existingAppt } = await admin
        .from("appointments")
        .select("starts_at, ends_at, dentist_membership_id")
        .eq("id", parsed.appointmentId)
        .eq("clinic_id", clinicId)
        .in("patient_id", patientIds)
        .in("status", ["requested", "confirmed", "rescheduled"])
        .maybeSingle();

      // Type assertion for test environment where mock client returns never
      const existingApptData = existingAppt as { starts_at: string; ends_at: string; dentist_membership_id: string | null } | null;

      if (!existingApptData) {
        throw new AppError(
          "CONFLICT",
          "Appointment not found or cannot be modified in its current status.",
        );
      }

      const durationMs =
        new Date(existingApptData.ends_at).getTime() -
        new Date(existingApptData.starts_at).getTime();
      rescheduleWindow = {
        starts_at: nextStart.toISOString(),
        ends_at: new Date(
          nextStart.getTime() + Math.max(durationMs, 5 * 60_000),
        ).toISOString(),
      };

      // The new time must be workable for the assigned dentist (working
      // hours, approved leave, no confirmed clash). The DB exclusion
      // constraint cannot enforce this here because the row lands in
      // "rescheduled" status. Unassigned appointments are validated by
      // staff when they confirm.
      if (existingApptData.dentist_membership_id) {
        await assertDentistAvailableForWindow(clinicId, {
          dentistMembershipId: existingApptData.dentist_membership_id as string,
          startsAt: rescheduleWindow.starts_at,
          endsAt: rescheduleWindow.ends_at,
          excludeAppointmentId: parsed.appointmentId,
        });
      }
    }

    const nextStatus = parsed.action === "cancel" ? "cancelled" : "rescheduled";
    // Type assertion for test environment where mock client returns never
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const adminAny = admin as any;
    const { data, error } = await adminAny
      .from("appointments")
      .update({
        status: nextStatus,
        ...(rescheduleWindow ?? {}),
        ...(parsed.action === "cancel" && parsed.reason
          ? { cancellation_reason: parsed.reason }
          : {}),
      })
      .eq("id", parsed.appointmentId)
      .eq("clinic_id", clinicId)
      .in("patient_id", patientIds)
      .in("status", ["requested", "confirmed", "rescheduled"])
      .select("id, starts_at, ends_at, status, booking_type, cancellation_reason")
      .maybeSingle();

    if (error?.code === "23P01") {
      throw new AppError(
        "CONFLICT",
        "That time slot conflicts with an existing appointment.",
      );
    }

    if (error || !data) {
      throw new AppError(
        "CONFLICT",
        "Appointment not found or cannot be modified in its current status.",
      );
    }

    await recordClinicAuditEvent({
      clinicId,
      actorUserId: user.id,
      action: `appointment.patient_${parsed.action}`,
      entityType: "appointment",
      entityId: data.id,
      summary: `Patient ${
        parsed.action === "cancel" ? "cancelled" : "rescheduled"
      } appointment via portal`,
    });

    return NextResponse.json({ ok: true, data });
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/clinics/[clinicId]/portal",
      method: "PATCH",
    });
  }
}
