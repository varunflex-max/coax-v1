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

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function sendStaffInviteEmail(params: {
  to: string;
  clinicName: string;
  boundRole: string;
  registrationCode: string;
  joinUrl: string;
}) {
  const safeClinic = escapeHtml(params.clinicName);
  const safeRole = escapeHtml(params.boundRole);
  const safeCode = escapeHtml(params.registrationCode);
  const safeUrl = escapeHtml(params.joinUrl);
  return dispatchEmail({
    to: params.to,
    subject: `You are invited to join ${params.clinicName} on COAX`,
    html: `<p>You have been invited to join <strong>${safeClinic}</strong> as <strong>${safeRole}</strong>.</p><p>Use registration code: <code>${safeCode}</code> at <a href="${safeUrl}">${safeUrl}</a> (expires in 7 days).</p>`,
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

  const safePatient = escapeHtml(params.patientName);
  const safeTreatment = escapeHtml(params.treatmentName);
  const safeClinic = escapeHtml(params.clinicName);
  const safeDateTime = escapeHtml(params.dateTimeLabel);

  // Never include clinical notes or medical conditions in email content.
  return dispatchEmail({
    to: params.to,
    subject: subjectMap[params.event],
    html: `<p>Hello ${safePatient},</p><p>Your appointment for <strong>${safeTreatment}</strong> at <strong>${safeClinic}</strong> (${safeDateTime}) is currently marked: <strong>${params.event.replace("_", " ")}</strong>.</p>`,
  });
}
