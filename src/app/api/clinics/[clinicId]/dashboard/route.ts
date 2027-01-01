import { NextRequest, NextResponse } from "next/server";
import { hasClinicPermission } from "@/lib/auth/roles";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validation/common";
import { requireClinicPermission } from "@/server/authorization/rbac";
import { AppError, toErrorResponse } from "@/server/errors/app-error";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ clinicId: string }> },
) {
  try {
    const { clinicId } = await context.params;
    uuidSchema.parse(clinicId);
    const ctx = await requireClinicPermission(clinicId, "dashboard:read");
    const supabase = await createSupabaseServerClient();

    const canReadClinical = hasClinicPermission(ctx.roles, "clinical_notes:read");

    let activityFeedQuery = supabase
      .from("clinic_activity_logs")
      .select("id, action, summary, created_at")
      .eq("clinic_id", clinicId)
      .order("created_at", { ascending: false })
      .limit(15);

    if (!canReadClinical) {
      activityFeedQuery = activityFeedQuery.not("action", "like", "clinical_visit%");
    }

    const [
      { count: appointmentCount, error: appointmentCountErr },
      { count: pendingRequestsCount, error: pendingRequestsCountErr },
      { count: patientCount, error: patientCountErr },
      { count: clinicalVisitCount, error: clinicalVisitCountErr },
      { data: upcomingAppointments, error: upcomingAppointmentsErr },
      { data: activityFeed, error: activityFeedErr },
    ] = await Promise.all([
      supabase
        .from("appointments")
        .select("id", { count: "exact", head: true })
        .eq("clinic_id", clinicId),
      supabase
        .from("appointments")
        .select("id", { count: "exact", head: true })
        .eq("clinic_id", clinicId)
        .eq("status", "requested"),
      supabase
        .from("patients")
        .select("id", { count: "exact", head: true })
        .eq("clinic_id", clinicId)
        .is("deleted_at", null),
      canReadClinical
        ? supabase
            .from("clinical_visits")
            .select("id", { count: "exact", head: true })
            .eq("clinic_id", clinicId)
        : Promise.resolve({ count: 0, error: null }),
      supabase
        .from("appointments")
        .select(
          "id, starts_at, ends_at, status, booking_type, patients(full_name), treatments(name), clinic_memberships(id, profiles(full_name))",
        )
        .eq("clinic_id", clinicId)
        .gte("starts_at", new Date().toISOString())
        .in("status", ["requested", "confirmed", "checked_in", "rescheduled"])
        .order("starts_at", { ascending: true })
        .limit(10),
      activityFeedQuery,
    ]);

    if (
      appointmentCountErr ||
      pendingRequestsCountErr ||
      patientCountErr ||
      clinicalVisitCountErr ||
      upcomingAppointmentsErr ||
      activityFeedErr
    ) {
      throw new AppError(
        "INTERNAL_ERROR",
        "Unable to load clinic dashboard.",
      );
    }

    return NextResponse.json({
      ok: true,
      data: {
        serverTimestamp: new Date().toISOString(),
        appointmentCount: appointmentCount ?? 0,
        pendingRequestsCount: pendingRequestsCount ?? 0,
        patientCount: patientCount ?? 0,
        clinicalVisitCount: canReadClinical ? (clinicalVisitCount ?? 0) : null,
        upcomingAppointments: upcomingAppointments ?? [],
        activityFeed: activityFeed ?? [],
      },
    });
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/clinics/[clinicId]/dashboard",
      method: "GET",
    });
  }
}
