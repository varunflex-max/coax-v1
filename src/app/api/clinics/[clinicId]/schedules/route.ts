import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { hasClinicPermission } from "@/lib/auth/roles";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validation/common";
import { clinicLocalMinutesToUtc } from "@/modules/scheduling/service";
import { requireClinicPermission } from "@/server/authorization/rbac";
import { AppError, toErrorResponse } from "@/server/errors/app-error";
import { recordClinicAuditEvent } from "@/server/logging/audit";
import { assertSameOrigin } from "@/server/http/request";

const dateOnlySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD.");

/**
 * Leave dates are submitted as clinic-local calendar dates, not instants.
 * "13 Dec" means the dentist's whole working day at that clinic, which is a
 * different UTC range in Tokyo than in New York. Timestamp input is still
 * accepted for backwards compatibility.
 */
const createLeaveSchema = z
  .object({
    requestType: z.enum(["leave", "schedule_change"]),
    startDate: dateOnlySchema.optional(),
    endDate: dateOnlySchema.optional(),
    startsAt: z.string().datetime().optional(),
    endsAt: z.string().datetime().optional(),
    reason: z.string().trim().max(500).optional(),
  })
  .refine(
    (value) =>
      (value.startDate !== undefined && value.endDate !== undefined) ||
      (value.startsAt !== undefined && value.endsAt !== undefined),
    {
      message:
        "Provide either startDate/endDate or startsAt/endsAt for the request.",
      path: ["startDate"],
    },
  );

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
    return toErrorResponse(err, {
      endpoint: "/api/clinics/[clinicId]/schedules",
      method: "GET",
    });
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ clinicId: string }> },
) {
  try {
    assertSameOrigin(request);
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
    const supabase = await createSupabaseServerClient();

    let startsAt: string;
    let endsAt: string;

    if (parsed.startDate && parsed.endDate) {
      const { data: clinic, error: clinicErr } = await supabase
        .from("clinics")
        .select("timezone")
        .eq("id", clinicId)
        .maybeSingle();

      if (clinicErr || !clinic) {
        throw new AppError("NOT_FOUND", "Clinic not found.");
      }

      const timeZone = (clinic.timezone as string) || "UTC";
      // 00:00 on the first day through 24:00 on the last day, in clinic time.
      startsAt = clinicLocalMinutesToUtc(
        parsed.startDate,
        0,
        timeZone,
      ).toISOString();
      endsAt = clinicLocalMinutesToUtc(
        parsed.endDate,
        24 * 60,
        timeZone,
      ).toISOString();
    } else {
      startsAt = parsed.startsAt!;
      endsAt = parsed.endsAt!;
    }

    if (new Date(endsAt) <= new Date(startsAt)) {
      throw new AppError(
        "VALIDATION_ERROR",
        "The last day of the request must be on or after the first day.",
      );
    }

    const { data, error } = await supabase
      .from("schedule_change_requests")
      .insert({
        clinic_id: clinicId,
        dentist_membership_id: ctx.membershipId,
        request_type: parsed.requestType,
        starts_at: startsAt,
        ends_at: endsAt,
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
    return toErrorResponse(err, {
      endpoint: "/api/clinics/[clinicId]/schedules",
      method: "POST",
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
    return toErrorResponse(err, {
      endpoint: "/api/clinics/[clinicId]/schedules",
      method: "PATCH",
    });
  }
}
