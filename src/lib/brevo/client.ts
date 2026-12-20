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

const BREVO_SMTP_EMAIL_ENDPOINT = "https://api.brevo.com/v3/smtp/email";
const BREVO_REQUEST_TIMEOUT_MS = 10_000;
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
 * Server-only Brevo transactional email boundary.
 * Never imports or executes in browser code.
 */
export async function sendTransactionalEmail(
  input: SendEmailInput,
): Promise<SendEmailResult> {
  if (typeof window !== "undefined") {
    throw new Error("sendTransactionalEmail() must only run on the server.");
  }

  const env = getServerEnv();
  if (!env.BREVO_API_KEY || !env.BREVO_FROM_EMAIL) {
    return {
      sent: false,
      reason: "Brevo email is not configured.",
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

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), BREVO_REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(BREVO_SMTP_EMAIL_ENDPOINT, {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        "api-key": env.BREVO_API_KEY,
      },
      body: JSON.stringify({
        sender: {
          email: env.BREVO_FROM_EMAIL,
          name: env.BREVO_FROM_NAME,
        },
        to: recipients.map((email) => ({ email })),
        subject,
        htmlContent: input.html,
        ...(input.text ? { textContent: input.text } : {}),
      }),
      signal: controller.signal,
    });

    const rawBody = await response.text().catch(() => "");
    let parsedBody: { messageId?: string } = {};
    if (rawBody) {
      try {
        parsedBody = JSON.parse(rawBody) as { messageId?: string };
      } catch {
        parsedBody = {};
      }
    }

    if (response.status === 201) {
      return {
        sent: true,
        id:
          typeof parsedBody.messageId === "string"
            ? parsedBody.messageId
            : undefined,
      };
    }

    if (response.status === 429 || response.status >= 500) {
      throw new EmailProviderRetryableError(
        `Brevo email delivery temporarily failed (HTTP ${response.status}).`,
      );
    }

    // Never include the provider response body, recipient, or key in the reason.
    return {
      sent: false,
      reason: `Brevo rejected the email request (HTTP ${response.status}).`,
    };
  } catch (err) {
    if (err instanceof EmailProviderRetryableError) {
      throw err;
    }
    if (err instanceof Error && err.name === "AbortError") {
      throw new EmailProviderRetryableError("Brevo email request timed out.");
    }
    throw new EmailProviderRetryableError(
      "Brevo email request failed due to a network error.",
    );
  } finally {
    clearTimeout(timeout);
  }
}
