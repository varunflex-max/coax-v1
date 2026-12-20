import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getServerEnv } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { sendBookingLifecycleEmail } from "@/modules/notifications/service";
import { formatClinicDateTimeLabel } from "@/lib/time/clinic-time";
import { AppError, toErrorResponse } from "@/server/errors/app-error";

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
    const in24h = new Date(now.getTime() + 24 * 60 * 60 * 1000);

    const { data: dueAppointments, error } = await admin
      .from("appointments")
      .select(
        "id, starts_at, clinics!inner(name, timezone), patients!inner(full_name, email), treatments!inner(name)",
      )
      .eq("status", "confirmed")
      .is("reminder_sent_at", null)
      .gte("starts_at", now.toISOString())
      .lte("starts_at", in24h.toISOString())
      .limit(50);

    if (error) {
      throw new AppError("INTERNAL_ERROR", "Unable to query due reminders.");
    }

    let sentCount = 0;
    for (const appt of dueAppointments ?? []) {
      const patient = Array.isArray(appt.patients)
        ? appt.patients[0]
        : appt.patients;
      const clinic = Array.isArray(appt.clinics)
        ? appt.clinics[0]
        : appt.clinics;
      const treatment = Array.isArray(appt.treatments)
        ? appt.treatments[0]
        : appt.treatments;

      if (!patient?.email) continue;

      // Claim before sending: stamp reminder_sent_at with a conditional
      // update so overlapping cron runs cannot both email the same patient.
      // The stamp is reverted if delivery fails, preserving the retry.
      const claimedAt = new Date().toISOString();
      const { data: claimed } = await admin
        .from("appointments")
        .update({ reminder_sent_at: claimedAt })
        .eq("id", appt.id)
        .is("reminder_sent_at", null)
        .eq("status", "confirmed")
        .select("id");
      if (!claimed || claimed.length === 0) continue;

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
        await admin
          .from("appointments")
          .update({ reminder_sent_at: null })
          .eq("id", appt.id)
          .eq("reminder_sent_at", claimedAt);
      }
    }

    return NextResponse.json({
      ok: true,
      data: { processed: (dueAppointments ?? []).length, sentCount },
    });
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/cron/appointment-reminders",
      method: "GET",
    });
  }
}
