import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { hasClinicPermission } from "@/lib/auth/roles";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validation/common";
import { requireClinicPermission } from "@/server/authorization/rbac";
import { AppError, toErrorResponse } from "@/server/errors/app-error";
import { recordClinicAuditEvent } from "@/server/logging/audit";

const createLeaveSchema = z.object({
  requestType: z.enum(["leave", "schedule_change"]),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
  reason: z.string().trim().max(500).optional(),
});

const reviewLeaveSchema = z.object({
  requestId: z.string().uuid(),
  status: z.enum(["approved", "rejected"]),
});

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ clinicId: string }> },
) {
  try {
    const { clinicId } = await context.params;
    uuidSchema.parse(clinicId);
    await requireClinicPermission(clinicId, "dashboard:read");
    const supabase = await createSupabaseServerClient();

    const [{ data: schedules }, { data: requests }] = await Promise.all([
      supabase
        .from("dentist_schedules")
        .select(
          "id, dentist_membership_id, day_of_week, start_time, end_time, is_active, clinic_memberships(profiles(full_name))",
        )
        .eq("clinic_id", clinicId)
        .order("day_of_week", { ascending: true }),
      supabase
        .from("schedule_change_requests")
        .select(
          "id, dentist_membership_id, request_type, starts_at, ends_at, reason, status, created_at, clinic_memberships(profiles(full_name))",
        )
        .eq("clinic_id", clinicId)
        .order("created_at", { ascending: false }),
    ]);

    return NextResponse.json({
      ok: true,
      data: {
        schedules: schedules ?? [],
        requests: requests ?? [],
      },
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ clinicId: string }> },
) {
  try {
    const { clinicId } = await context.params;
    uuidSchema.parse(clinicId);
    const ctx = await requireClinicPermission(clinicId, "dashboard:read");
    if (
      !hasClinicPermission(ctx.roles, "schedule:request_leave") &&
      !hasClinicPermission(ctx.roles, "schedule:manage")
    ) {
      throw new AppError(
        "FORBIDDEN",
        "Only dentists or schedule managers can submit leave requests.",
      );
    }

    const parsed = createLeaveSchema.parse(await request.json());
    if (new Date(parsed.endsAt) <= new Date(parsed.startsAt)) {
      throw new AppError(
        "VALIDATION_ERROR",
        "End time must be after start time.",
      );
    }

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("schedule_change_requests")
      .insert({
        clinic_id: clinicId,
        dentist_membership_id: ctx.membershipId,
        request_type: parsed.requestType,
        starts_at: parsed.startsAt,
        ends_at: parsed.endsAt,
        reason: parsed.reason ?? null,
        status: "pending",
      })
      .select("*")
      .single();

    if (error || !data) {
      throw new AppError("INTERNAL_ERROR", "Unable to submit leave request.");
    }

    await recordClinicAuditEvent(supabase, {
      clinicId,
      actorUserId: ctx.user.id,
      action: "schedule_request.submitted",
      entityType: "schedule_change_request",
      entityId: data.id,
      summary: `Submitted ${parsed.requestType} request`,
    });

    return NextResponse.json({ ok: true, data }, { status: 201 });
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
    const ctx = await requireClinicPermission(clinicId, "schedule:manage");
    const parsed = reviewLeaveSchema.parse(await request.json());
    const supabase = await createSupabaseServerClient();

    const { data, error } = await supabase
      .from("schedule_change_requests")
      .update({
        status: parsed.status,
        reviewed_by: ctx.user.id,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", parsed.requestId)
      .eq("clinic_id", clinicId)
      .eq("status", "pending")
      .select("*")
      .single();

    if (error || !data) {
      throw new AppError("NOT_FOUND", "Schedule request not found.");
    }

    await recordClinicAuditEvent(supabase, {
      clinicId,
      actorUserId: ctx.user.id,
      action: `schedule_request.${parsed.status}`,
      entityType: "schedule_change_request",
      entityId: data.id,
      summary: `Marked schedule request as ${parsed.status}`,
    });

    return NextResponse.json({ ok: true, data });
  } catch (err) {
    return toErrorResponse(err);
  }
}
