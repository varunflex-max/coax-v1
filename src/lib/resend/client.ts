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

const RESEND_EMAIL_ENDPOINT = "https://api.resend.com/emails";
const RESEND_REQUEST_TIMEOUT_MS = 10_000;
const EMAIL_ADDRESS_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Error raised for transient provider failures (429, 5xx, timeout, network).
 * The notifications service retries only errors marked retryable; permanent
 * 4xx responses are returned as `{ sent: false }` instead of thrown.
 */
export class EmailProviderRetryableError extends Error {
  readonly retryable = true;

  constructor(message: string) {
    super(message);
    this.name = "EmailProviderRetryableError";
  }
}

function normalizeRecipients(to: string | string[]): string[] {
  const values = Array.isArray(to) ? to : [to];
  return values.map((value) => value.trim());
}

function isValidRecipient(value: string): boolean {
  return (
    value.length > 0 &&
    !/[\r\n]/.test(value) &&
    EMAIL_ADDRESS_PATTERN.test(value)
  );
}

/**
 * Server-only Resend transactional email boundary.
 * Never imports or executes in browser code.
 */
export async function sendTransactionalEmail(
  input: SendEmailInput,
): Promise<SendEmailResult> {
  if (typeof window !== "undefined") {
    throw new Error("sendTransactionalEmail() must only run on the server.");
  }

  const env = getServerEnv();
  if (!env.RESEND_API_KEY || !env.RESEND_FROM_EMAIL) {
    return {
      sent: false,
      reason: "Resend email is not configured.",
    };
  }

  const recipients = normalizeRecipients(input.to);
  if (recipients.length === 0 || !recipients.every(isValidRecipient)) {
    return {
      sent: false,
      reason: "Invalid email recipient.",
    };
  }

  const subject = input.subject.replace(/[\r\n]+/g, " ").trim();
  if (!subject) {
    return {
      sent: false,
      reason: "Email subject is required.",
    };
  }

  const fromName = env.RESEND_FROM_NAME.replace(/[\r\n<>]+/g, " ").trim();
  const from = fromName
    ? `${fromName} <${env.RESEND_FROM_EMAIL}>`
    : env.RESEND_FROM_EMAIL;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), RESEND_REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(RESEND_EMAIL_ENDPOINT, {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        authorization: `Bearer ${env.RESEND_API_KEY}`,
      },
      body: JSON.stringify({
        from,
        to: recipients,
        subject,
        html: input.html,
        ...(input.text ? { text: input.text } : {}),
      }),
      signal: controller.signal,
    });

    const rawBody = await response.text().catch(() => "");
    let parsedBody: { id?: string } = {};
    if (rawBody) {
      try {
        parsedBody = JSON.parse(rawBody) as { id?: string };
      } catch {
        parsedBody = {};
      }
    }

    if (response.status >= 200 && response.status < 300) {
      return {
        sent: true,
        id: typeof parsedBody.id === "string" ? parsedBody.id : undefined,
      };
    }

    if (response.status === 429 || response.status >= 500) {
      throw new EmailProviderRetryableError(
        `Resend email delivery temporarily failed (HTTP ${response.status}).`,
      );
    }

    // Never include the provider response body, recipient, or key in the reason.
    return {
      sent: false,
      reason: `Resend rejected the email request (HTTP ${response.status}).`,
    };
  } catch (err) {
    if (err instanceof EmailProviderRetryableError) {
      throw err;
    }
    if (err instanceof Error && err.name === "AbortError") {
      throw new EmailProviderRetryableError("Resend email request timed out.");
    }
    throw new EmailProviderRetryableError(
      "Resend email request failed due to a network error.",
    );
  } finally {
    clearTimeout(timeout);
  }
}
