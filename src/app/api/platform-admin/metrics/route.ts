import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { requirePlatformAdmin } from "@/server/authorization/rbac";
import { AppError, toErrorResponse } from "@/server/errors/app-error";

/**
 * Platform Administrator aggregate operational metrics (/api/platform-admin/metrics).
 * Strictly zero-PHI: never queries patients or clinical_visits.
 */
export async function GET() {
  try {
    await requirePlatformAdmin();
    const admin = createSupabaseAdminClient();
    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const [
      { data: clinicRows, error: clinicError },
      { data: subscriptionRows, error: subError },
      { count: appointmentsLast24h, error: apptError },
      { count: webhookEventsLast24h, error: webhookError },
    ] = await Promise.all([
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (admin as any)
        .from("clinics")
        .select("status")
        .is("deleted_at", null),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (admin as any)
        .from("subscriptions")
        .select("status"),
      admin
        .from("appointments")
        .select("id", { count: "exact", head: true })
        .gte("created_at", since24h),
      admin
        .from("webhook_events")
        .select("id", { count: "exact", head: true })
        .gte("processed_at", since24h),
    ]);

    if (clinicError || subError || apptError || webhookError) {
      throw new AppError("INTERNAL_ERROR", "Unable to load platform metrics.");
    }

    const clinicCounts = { total: 0, active: 0, locked: 0, suspended: 0 };
    for (const row of clinicRows ?? []) {
      clinicCounts.total += 1;
      if (row.status === "active") clinicCounts.active += 1;
      else if (row.status === "locked") clinicCounts.locked += 1;
      else if (row.status === "suspended") clinicCounts.suspended += 1;
    }

    const subCounts = {
      trialing: 0,
      active: 0,
      pastDue: 0,
      expired: 0,
      locked: 0,
      cancelled: 0,
    };
    for (const row of subscriptionRows ?? []) {
      if (row.status === "trialing") subCounts.trialing += 1;
      else if (row.status === "active") subCounts.active += 1;
      else if (row.status === "past_due") subCounts.pastDue += 1;
      else if (row.status === "expired") subCounts.expired += 1;
      else if (row.status === "locked") subCounts.locked += 1;
      else if (row.status === "cancelled") subCounts.cancelled += 1;
    }

    return NextResponse.json(
      {
        ok: true,
        data: {
          clinics: clinicCounts,
          subscriptions: subCounts,
          operationsLast24h: {
            appointmentsCreated: appointmentsLast24h ?? 0,
            webhookEventsProcessed: webhookEventsLast24h ?? 0,
          },
          timestamp: new Date().toISOString(),
        },
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/platform-admin/metrics",
      method: "GET",
    });
  }
}
