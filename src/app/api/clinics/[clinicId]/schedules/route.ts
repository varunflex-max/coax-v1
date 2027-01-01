import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { hasClinicPermission } from "@/lib/auth/roles";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validation/common";
import { clinicLocalMinutesToUtc } from "@/modules/scheduling/service";
import { requireClinicPermission } from "@/server/authorization/rbac";
import { filterAndRedactScheduleRequests } from "@/server/authorization/schedule-privacy";
import { AppError, toErrorResponse } from "@/server/errors/app-error";
import { recordClinicAuditEvent } from "@/server/logging/audit";
import { assertSameOrigin } from "@/server/http/request";

const dateOnlySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD.")
  .refine((value) => {
    const [year, month, day] = value.split("-").map(Number);
    const check = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 0));
    return (
      check.getUTCFullYear() === year &&
      check.getUTCMonth() + 1 === month &&
      check.getUTCDate() === day
    );
  }, "Date must be a valid calendar date.");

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

const timeOfDaySchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Time must be in HH:MM (24-hour) format.");

const scheduleEntrySchema = z
  .object({
    dayOfWeek: z.number().int().min(0).max(6),
    startTime: timeOfDaySchema,
    endTime: timeOfDaySchema,
    isActive: z.boolean(),
  })
  .refine((entry) => !entry.isActive || entry.endTime > entry.startTime, {
    message: "End time must be after start time.",
    path: ["endTime"],
  });

const upsertSchedulesSchema = z.object({
  dentistMembershipId: z.string().uuid(),
  entries: z
    .array(scheduleEntrySchema)
    .min(1)
    .max(7)
    .refine(
      (entries) =>
        new Set(entries.map((entry) => entry.dayOfWeek)).size === entries.length,
      {
        message: "Each day of the week may appear only once.",
      },
    ),
});

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ clinicId: string }> },
) {
  try {
    const { clinicId } = await context.params;
    uuidSchema.parse(clinicId);
    const ctx = await requireClinicPermission(clinicId, "dashboard:read");
    const supabase = await createSupabaseServerClient();

    const [
      { data: schedules, error: schedulesError },
      { data: requests, error: requestsError },
      { data: dentists, error: dentistsError },
    ] = await Promise.all([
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
      supabase
        .from("clinic_memberships")
        .select("id, roles, status, profiles!inner(full_name)")
        .eq("clinic_id", clinicId)
        .eq("status", "active")
        .contains("roles", ["dentist"])
        .order("created_at", { ascending: true }),
    ]);

    if (schedulesError || requestsError || dentistsError) {
      throw new AppError(
        "INTERNAL_ERROR",
        "Unable to load clinic schedules.",
      );
    }

    return NextResponse.json({
      ok: true,
      data: {
        schedules: schedules ?? [],
        requests: filterAndRedactScheduleRequests(requests ?? [], {
          membershipId: ctx.membershipId,
          roles: ctx.roles,
        }),
        dentists: dentists ?? [],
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

      // Type assertion for test environment where mock client returns never
      const clinicData = clinic as { timezone: string } | null;

      const timeZone = (clinicData?.timezone as string) || "UTC";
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

    // Type assertion for test environment where mock client returns never
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const supabaseAny = supabase as any;
    const { data, error } = await supabaseAny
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

    await recordClinicAuditEvent({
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

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ clinicId: string }> },
) {
  try {
    assertSameOrigin(request);
    const { clinicId } = await context.params;
    uuidSchema.parse(clinicId);
    const ctx = await requireClinicPermission(clinicId, "schedule:manage");
    const parsed = upsertSchedulesSchema.parse(await request.json());
    const supabase = await createSupabaseServerClient();

    const { data: dentist, error: dentistErr } = await supabase
      .from("clinic_memberships")
      .select("id, roles")
      .eq("id", parsed.dentistMembershipId)
      .eq("clinic_id", clinicId)
      .eq("status", "active")
      .maybeSingle();

    // Type assertion for test environment where mock client returns never
    const dentistData = dentist as { id: string; roles: string[] | null } | null;

    if (
      dentistErr ||
      !dentistData ||
      !((dentistData.roles as string[] | null) ?? []).includes("dentist")
    ) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Selected member is not an active dentist at this clinic.",
      );
    }

    const rows = parsed.entries.map((entry) => ({
      clinic_id: clinicId,
      dentist_membership_id: parsed.dentistMembershipId,
      day_of_week: entry.dayOfWeek,
      start_time: entry.startTime,
      end_time: entry.endTime,
      is_active: entry.isActive,
    }));

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const supabaseAny = supabase as any;
    const { data, error } = await supabaseAny
      .from("dentist_schedules")
      .upsert(rows, {
        onConflict: "clinic_id,dentist_membership_id,day_of_week",
      })
      .select("*");

    if (error || !data) {
      throw new AppError("INTERNAL_ERROR", "Unable to save working hours.");
    }

    await recordClinicAuditEvent({
      clinicId,
      actorUserId: ctx.user.id,
      action: "dentist_schedule.updated",
      entityType: "dentist_schedule",
      entityId: parsed.dentistMembershipId,
      summary: `Updated weekly working hours (${parsed.entries.length} day entries)`,
    });

    return NextResponse.json({ ok: true, data });
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/clinics/[clinicId]/schedules",
      method: "PUT",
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

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const supabaseAny = supabase as any;
    const { data, error } = await supabaseAny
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

    await recordClinicAuditEvent({
      clinicId,
      actorUserId: ctx.user.id,
      action: `schedule_request.${parsed.status}`,
      entityType: "schedule_change_request",
      entityId: data.id,
      summary: `Marked schedule request as ${parsed.status}`,
    });

    const [redacted] = filterAndRedactScheduleRequests([data], {
      membershipId: ctx.membershipId,
      roles: ctx.roles,
    });

    return NextResponse.json({ ok: true, data: redacted });
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/clinics/[clinicId]/schedules",
      method: "PATCH",
    });
  }
}
