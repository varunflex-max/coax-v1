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
  reason: z.string().trim().max(280).optional(),
});

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ clinicId: string }> },
) {
  try {
    const { clinicId } = await context.params;
    uuidSchema.parse(clinicId);
    const user = await requireAuthenticatedUser();
    const admin = createSupabaseAdminClient();

    const { data: patients } = await admin
      .from("patients")
      .select("id")
      .eq("clinic_id", clinicId)
      .is("deleted_at", null)
      .or(`portal_user_id.eq.${user.id},email.eq.${user.email.toLowerCase()}`);

    const patientIds = (patients ?? []).map((p) => p.id as string);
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

    const { data: patients } = await admin
      .from("patients")
      .select("id")
      .eq("clinic_id", clinicId)
      .is("deleted_at", null)
      .or(`portal_user_id.eq.${user.id},email.eq.${user.email.toLowerCase()}`);

    const patientIds = (patients ?? []).map((p) => p.id as string);
    if (patientIds.length === 0) {
      throw new AppError("FORBIDDEN", "No matching patient record found.");
    }

    const nextStatus = parsed.action === "cancel" ? "cancelled" : "rescheduled";
    const { data, error } = await admin
      .from("appointments")
      .update({
        status: nextStatus,
        ...(parsed.reason ? { cancellation_reason: parsed.reason } : {}),
      })
      .eq("id", parsed.appointmentId)
      .eq("clinic_id", clinicId)
      .in("patient_id", patientIds)
      .select("*")
      .single();

    if (error || !data) {
      throw new AppError("NOT_FOUND", "Appointment not found for your account.");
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
