import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  EmailProviderRetryableError,
  sendTransactionalEmail,
} from "@/lib/brevo/client";
import { sendBookingLifecycleEmail } from "@/modules/notifications/service";

const ENV_KEYS = [
  "BREVO_API_KEY",
  "BREVO_FROM_EMAIL",
  "BREVO_FROM_NAME",
] as const;

let savedEnv: Record<string, string | undefined> = {};

beforeEach(() => {
  savedEnv = Object.fromEntries(
    ENV_KEYS.map((key) => [key, process.env[key]]),
  );
  process.env.BREVO_API_KEY = "test-brevo-api-key";
  process.env.BREVO_FROM_EMAIL = "no-reply@example.com";
  process.env.BREVO_FROM_NAME = "COAX Test";
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = savedEnv[key];
    }
  }
  vi.unstubAllGlobals();
});

describe("Brevo transactional email adapter", () => {
  it("skips cleanly when the API key is not configured", async () => {
    delete process.env.BREVO_API_KEY;

    const result = await sendTransactionalEmail({
      to: "patient@example.com",
      subject: "Appointment",
      html: "<p>Hello</p>",
    });

    expect(result.sent).toBe(false);
    expect(result.reason).toContain("not configured");
  });

  it("posts the expected payload and maps messageId to id", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ messageId: "brevo-msg-1" }), {
        status: 201,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await sendTransactionalEmail({
      to: ["patient@example.com", "second@example.com"],
      subject: "Appointment\r\nInjected",
      html: "<p>Hello</p>",
      text: "Hello",
    });

    expect(result).toEqual({ sent: true, id: "brevo-msg-1" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://api.brevo.com/v3/smtp/email");
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({
      "api-key": "test-brevo-api-key",
      "content-type": "application/json",
    });
    const body = JSON.parse(String(init.body)) as {
      sender: { email: string; name: string };
      to: { email: string }[];
      subject: string;
      htmlContent: string;
      textContent?: string;
    };
    expect(body.sender).toEqual({
      email: "no-reply@example.com",
      name: "COAX Test",
    });
    expect(body.to).toEqual([
      { email: "patient@example.com" },
      { email: "second@example.com" },
    ]);
    expect(body.subject).toBe("Appointment Injected");
    expect(body.htmlContent).toBe("<p>Hello</p>");
    expect(body.textContent).toBe("Hello");
  });

  it("returns a safe permanent failure for 4xx responses without retrying", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ message: "invalid key" }), {
        status: 401,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await sendTransactionalEmail({
      to: "patient@example.com",
      subject: "Appointment",
      html: "<p>Hello</p>",
    });

    expect(result.sent).toBe(false);
    expect(result.reason).toContain("HTTP 401");
    expect(result.reason).not.toContain("test-brevo-api-key");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("throws a retryable error for 5xx so bounded retry can recover", async () => {
    const fetchMock = vi.fn(async () =>
      new Response("unavailable", { status: 503 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      sendTransactionalEmail({
        to: "patient@example.com",
        subject: "Appointment",
        html: "<p>Hello</p>",
      }),
    ).rejects.toBeInstanceOf(EmailProviderRetryableError);

    fetchMock.mockReset();
    fetchMock
      .mockResolvedValueOnce(new Response("unavailable", { status: 503 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ messageId: "brevo-msg-2" }), {
          status: 201,
        }),
      );

    const status = await sendBookingLifecycleEmail({
      to: "patient@example.com",
      clinicName: "Clinic <One>",
      patientName: "Pat & Jane",
      treatmentName: "Cleaning",
      dateTimeLabel: "Tomorrow 10:00",
      event: "reminder_24h",
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(status.status).toBe("accepted");
    expect(status.providerId).toBe("brevo-msg-2");
  });
});
