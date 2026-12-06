import { sendTransactionalEmail } from "@/lib/resend/client";
import { withBoundedRetry } from "@/server/logging/api-logger";

export interface EmailDeliveryStatus {
  status: "accepted" | "failed" | "skipped";
  providerId?: string;
  error?: string;
}

async function dispatchEmail(params: {
  to: string;
  subject: string;
  html: string;
}): Promise<EmailDeliveryStatus> {
  try {
    const result = await withBoundedRetry(
      () => sendTransactionalEmail(params),
      { maxAttempts: 2, baseDelayMs: 100 },
    );

    if (!result.sent) {
      return {
        status: result.reason?.includes("not configured")
          ? "skipped"
          : "failed",
        error: result.reason,
      };
    }

    return {
      status: "accepted",
      providerId: result.id,
    };
  } catch (err) {
    return {
      status: "failed",
      error: err instanceof Error ? err.message : "Email dispatch failed",
    };
  }
}

export function sendStaffInviteEmail(params: {
  to: string;
  clinicName: string;
  boundRole: string;
  registrationCode: string;
  joinUrl: string;
}) {
  return dispatchEmail({
    to: params.to,
    subject: `You are invited to join ${params.clinicName} on COAX`,
    html: `<p>You have been invited to join <strong>${params.clinicName}</strong> as <strong>${params.boundRole}</strong>.</p><p>Use registration code: <code>${params.registrationCode}</code> at <a href="${params.joinUrl}">${params.joinUrl}</a> (expires in 7 days).</p>`,
  });
}

export function sendBookingLifecycleEmail(params: {
  to: string;
  clinicName: string;
  patientName: string;
  treatmentName: string;
  dateTimeLabel: string;
  event: "requested" | "confirmed" | "cancelled" | "rescheduled" | "reminder_24h";
}) {
  const subjectMap = {
    requested: `Appointment Request Received — ${params.clinicName}`,
    confirmed: `Appointment Confirmed — ${params.clinicName}`,
    cancelled: `Appointment Cancelled — ${params.clinicName}`,
    rescheduled: `Appointment Rescheduled — ${params.clinicName}`,
    reminder_24h: `Appointment Reminder (24h) — ${params.clinicName}`,
  } as const;

  // Never include clinical notes or medical conditions in email content.
  return dispatchEmail({
    to: params.to,
    subject: subjectMap[params.event],
    html: `<p>Hello ${params.patientName},</p><p>Your appointment for <strong>${params.treatmentName}</strong> at <strong>${params.clinicName}</strong> (${params.dateTimeLabel}) is currently marked: <strong>${params.event.replace("_", " ")}</strong>.</p>`,
  });
}
