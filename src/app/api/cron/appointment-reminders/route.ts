import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getServerEnv } from "@/lib/env";
import { unwrapRelation } from "@/lib/supabase/relations";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { sendBookingLifecycleEmail } from "@/modules/notifications/service";
import { formatClinicDateTimeLabel } from "@/lib/time/clinic-time";
import { fetchSubscriptionLockReason } from "@/server/authorization/rbac";
import { AppError, toErrorResponse } from "@/server/errors/app-error";
import {
  buildReminderCursorFilter,
  REMINDER_PAGE_SIZE,
  type ReminderCursor,
} from "@/lib/appointments/reminder-cron";

function isValidCronAuth(authHeader: string | null, secret: string | undefined): boolean {
  if (!secret || !authHeader) return false;
  const expected = Buffer.from(`Bearer ${secret}`, "utf8");
  const actual = Buffer.from(authHeader, "utf8");
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

export async function GET(request: NextRequest) {
  try {
    const env = getServerEnv();
    const authHeader = request.headers.get("authorization");
    if (!isValidCronAuth(authHeader, env.CRON_SECRET)) {
      throw new AppError("UNAUTHORIZED", "Invalid cron authorization.");
    }

    const admin = createSupabaseAdminClient();
    const now = new Date();
    const nowIso = now.toISOString();
    const in24hIso = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();

    // Cache subscription lock reasons per subscription id for this request.
    const subscriptionLockCache = new Map<string, string | null>();

    let sentCount = 0;
    // Number of due reminder rows examined across all pages (including rows
    // skipped for missing patient email, locked subscription, or lost claim).
    let processed = 0;
    let cursor: ReminderCursor | null = null;

    while (true) {
      let query = admin
        .from("appointments")
        .select(
          "id, starts_at, clinics!inner(name, timezone, status, deleted_at, subscription_id), patients!inner(full_name, email), treatments!inner(name)",
        )
        .eq("status", "confirmed")
        .eq("clinics.status", "active")
        .is("clinics.deleted_at", null)
        .is("reminder_sent_at", null)
        .gte("starts_at", nowIso)
        .lte("starts_at", in24hIso);

      if (cursor) {
        query = query.or(buildReminderCursorFilter(cursor));
      }

      const { data: dueAppointments, error } = await query
        .order("starts_at", { ascending: true })
        .order("id", { ascending: true })
        .limit(REMINDER_PAGE_SIZE);

      if (error) {
        throw new AppError("INTERNAL_ERROR", "Unable to query due reminders.");
      }

      // Type assertion for test environment where mock client returns empty arrays
      // Cast through unknown to allow mock's generic empty array to match expected shape
      type AppointmentWithRelations = {
        patients?: { email?: string; full_name?: string } | { email?: string; full_name?: string }[];
        clinics?: { subscription_id: string | null; timezone: string; name?: string } | { subscription_id: string | null; timezone: string; name?: string }[];
        treatments?: { name: string; duration_minutes: number } | { name: string; duration_minutes: number }[];
        starts_at: string;
        id: string;
      } & Record<string, unknown>;
      const page = (dueAppointments ?? []) as unknown as Array<AppointmentWithRelations>;
      if (page.length === 0) break;

      for (const appt of page) {
        processed += 1;

        const patient = unwrapRelation(appt.patients);
        const clinic = unwrapRelation(appt.clinics);
        const treatment = unwrapRelation(appt.treatments);

        // Subscription entitlement: skip reminders for clinics whose
        // subscription is locked/expired/cancelled. A null subscription_id
        // preserves the existing behavior (no lock check).
        if (clinic?.subscription_id) {
          let lockReason = subscriptionLockCache.get(clinic.subscription_id);
          if (lockReason === undefined) {
            lockReason = await fetchSubscriptionLockReason(clinic.subscription_id);
            subscriptionLockCache.set(clinic.subscription_id, lockReason);
          }
          if (lockReason) continue;
        }

        if (!patient?.email) continue;

        // Claim before sending: stamp reminder_sent_at with a conditional
        // update so overlapping cron runs cannot both email the same patient.
        // The stamp is reverted if delivery fails, preserving the retry.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const adminAny = admin as any;
        const claimedAt = new Date().toISOString();
        const { data: claimed, error: claimErr } = await adminAny
          .from("appointments")
          .update({ reminder_sent_at: claimedAt })
          .eq("id", appt.id)
          .is("reminder_sent_at", null)
          .eq("status", "confirmed")
          .select("id");
        if (claimErr || !claimed || claimed.length === 0) continue;

        const res = await sendBookingLifecycleEmail({
          to: patient.email,
          clinicName: clinic?.name ?? "Your Dental Clinic",
          patientName: patient.full_name ?? "Patient",
          treatmentName: treatment?.name ?? "Dental Appointment",
          dateTimeLabel: formatClinicDateTimeLabel(
            new Date(appt.starts_at).toISOString(),
            (clinic as { timezone?: string } | undefined)?.timezone,
          ),
          event: "reminder_24h",
        });

        if (res.status === "accepted") {
          sentCount += 1;
        } else {
          // Delivery failed: clear our claim so the next cron run retries.
          await adminAny
            .from("appointments")
            .update({ reminder_sent_at: null })
            .eq("id", appt.id)
            .eq("reminder_sent_at", claimedAt);
        }
      }

      // A short page means there are no more due reminders for this run.
      if (page.length < REMINDER_PAGE_SIZE) break;

      const last = page[page.length - 1];
      if (!last) break;
      cursor = { startsAt: last.starts_at, id: last.id };
    }

    return NextResponse.json({
      ok: true,
      data: { processed, sentCount },
    });
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/cron/appointment-reminders",
      method: "GET",
    });
  }
}
