import { Resend } from "resend";
import { getServerEnv } from "@/lib/env";

export interface SendEmailInput {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
}

export interface SendEmailResult {
  sent: boolean;
  id?: string;
  reason?: string;
}

/**
 * Server-only Resend email dispatcher boundary.
 * Never imports or executes in browser code.
 */
export async function sendTransactionalEmail(
  input: SendEmailInput,
): Promise<SendEmailResult> {
  if (typeof window !== "undefined") {
    throw new Error("sendTransactionalEmail() must only run on the server.");
  }

  const env = getServerEnv();
  if (!env.RESEND_API_KEY) {
    return {
      sent: false,
      reason: "RESEND_API_KEY is not configured.",
    };
  }

  const resend = new Resend(env.RESEND_API_KEY);
  const { data, error } = await resend.emails.send({
    from: env.RESEND_FROM_EMAIL,
    to: input.to,
    subject: input.subject,
    html: input.html,
    text: input.text,
  });

  if (error) {
    return {
      sent: false,
      reason: error.message,
    };
  }

  return {
    sent: true,
    id: data?.id,
  };
}
