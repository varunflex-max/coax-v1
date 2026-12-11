import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validation/common";
import { requireAuthenticatedUser } from "@/server/auth/session";
import { AppError, toErrorResponse } from "@/server/errors/app-error";
import { recordClinicAuditEvent } from "@/server/logging/audit";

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
  user: { id: string; email: string },
): Promise<string[]> {
  const { data: clinic } = await admin
    .from("clinics")
    .select("id, status, deleted_at")
    .eq("id", clinicId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!clinic || clinic.status !== "active") {
    throw new AppError(
      "FORBIDDEN",
      "This clinic portal is currently unavailable.",
    );
  }

  const [{ data: byUser }, { data: byEmail }] = await Promise.all([
    admin
      .from("patients")
      .select("id")
      .eq("clinic_id", clinicId)
      .eq("portal_user_id", user.id)
      .is("deleted_at", null),
    admin
      .from("patients")
      .select("id")
      .eq("clinic_id", clinicId)
      .eq("email", user.email.toLowerCase())
      .is("deleted_at", null),
  ]);

  const ids = new Set<string>();
  for (const row of byUser ?? []) ids.add(row.id as string);
  for (const row of byEmail ?? []) ids.add(row.id as string);
  return Array.from(ids);
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ clinicId: string }> },
) {
  try {
    const { clinicId } = await context.params;
    uuidSchema.parse(clinicId);
    const user = await requireAuthenticatedUser();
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
    return toErrorResponse(err);
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ clinicId: string }> },
) {
  try {
    const { clinicId } = await context.params;
    uuidSchema.parse(clinicId);
    const user = await requireAuthenticatedUser();
    const parsed = portalActionSchema.parse(await request.json());
    const admin = createSupabaseAdminClient();
    const patientIds = await resolvePortalPatientIds(admin, clinicId, user);
    if (patientIds.length === 0) {
      throw new AppError("FORBIDDEN", "No matching patient record found.");
    }

    if (
      parsed.action === "reschedule" &&
      (!parsed.startsAt ||
        !parsed.endsAt ||
        new Date(parsed.endsAt) <= new Date(parsed.startsAt))
    ) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Rescheduling requires a valid startsAt and endsAt window.",
      );
    }

    const nextStatus = parsed.action === "cancel" ? "cancelled" : "rescheduled";
    const { data, error } = await admin
      .from("appointments")
      .update({
        status: nextStatus,
        ...(parsed.action === "reschedule"
          ? { starts_at: parsed.startsAt, ends_at: parsed.endsAt }
          : {}),
        ...(parsed.action === "cancel" && parsed.reason
          ? { cancellation_reason: parsed.reason }
          : {}),
      })
      .eq("id", parsed.appointmentId)
      .eq("clinic_id", clinicId)
      .in("patient_id", patientIds)
      .in("status", ["requested", "confirmed", "rescheduled"])
      .select("*")
      .maybeSingle();

    if (error || !data) {
      throw new AppError(
        "CONFLICT",
        "Appointment not found or cannot be modified in its current status.",
      );
    }

    await recordClinicAuditEvent(admin, {
      clinicId,
      actorUserId: user.id,
      action: `appointment.patient_${parsed.action}`,
      entityType: "appointment",
      entityId: data.id,
      summary: `Patient ${parsed.action}led appointment via portal`,
    });

    return NextResponse.json({ ok: true, data });
  } catch (err) {
    return toErrorResponse(err);
  }
}
