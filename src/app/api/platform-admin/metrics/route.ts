import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { requirePlatformAdmin } from "@/server/authorization/rbac";
import { toErrorResponse } from "@/server/errors/app-error";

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
      { count: totalClinics },
      { count: activeClinics },
      { count: lockedClinics },
      { count: suspendedClinics },
      { count: trialingSubs },
      { count: activeSubs },
      { count: pastDueSubs },
      { count: cancelledSubs },
      { count: appointmentsLast24h },
      { count: webhookEventsLast24h },
    ] = await Promise.all([
      admin
        .from("clinics")
        .select("id", { count: "exact", head: true })
        .is("deleted_at", null),
      admin
        .from("clinics")
        .select("id", { count: "exact", head: true })
        .eq("status", "active")
        .is("deleted_at", null),
      admin
        .from("clinics")
        .select("id", { count: "exact", head: true })
        .eq("status", "locked")
        .is("deleted_at", null),
      admin
        .from("clinics")
        .select("id", { count: "exact", head: true })
        .eq("status", "suspended")
        .is("deleted_at", null),
      admin
        .from("subscriptions")
        .select("id", { count: "exact", head: true })
        .eq("status", "trialing"),
      admin
        .from("subscriptions")
        .select("id", { count: "exact", head: true })
        .eq("status", "active"),
      admin
        .from("subscriptions")
        .select("id", { count: "exact", head: true })
        .eq("status", "past_due"),
      admin
        .from("subscriptions")
        .select("id", { count: "exact", head: true })
        .eq("status", "cancelled"),
      admin
        .from("appointments")
        .select("id", { count: "exact", head: true })
        .gte("created_at", since24h),
      admin
        .from("webhook_events")
        .select("id", { count: "exact", head: true })
        .gte("processed_at", since24h),
    ]);

    return NextResponse.json(
      {
        ok: true,
        data: {
          clinics: {
            total: totalClinics ?? 0,
            active: activeClinics ?? 0,
            locked: lockedClinics ?? 0,
            suspended: suspendedClinics ?? 0,
          },
          subscriptions: {
            trialing: trialingSubs ?? 0,
            active: activeSubs ?? 0,
            pastDue: pastDueSubs ?? 0,
            cancelled: cancelledSubs ?? 0,
          },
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
