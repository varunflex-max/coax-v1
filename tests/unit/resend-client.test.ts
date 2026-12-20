import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  EmailProviderRetryableError,
  sendTransactionalEmail,
} from "@/lib/resend/client";
import { sendBookingLifecycleEmail } from "@/modules/notifications/service";

const ENV_KEYS = [
  "RESEND_API_KEY",
  "RESEND_FROM_EMAIL",
  "RESEND_FROM_NAME",
] as const;

let savedEnv: Record<string, string | undefined> = {};

beforeEach(() => {
  savedEnv = Object.fromEntries(
    ENV_KEYS.map((key) => [key, process.env[key]]),
  );
  process.env.RESEND_API_KEY = "test-resend-api-key";
  process.env.RESEND_FROM_EMAIL = "no-reply@example.com";
  process.env.RESEND_FROM_NAME = "COAX Test";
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

describe("Resend transactional email adapter", () => {
  it("skips cleanly when the API key is not configured", async () => {
    delete process.env.RESEND_API_KEY;

    const result = await sendTransactionalEmail({
      to: "patient@example.com",
      subject: "Appointment",
      html: "<p>Hello</p>",
    });

    expect(result.sent).toBe(false);
    expect(result.reason).toContain("not configured");
  });

  it("posts the expected payload and maps id", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ id: "resend-msg-1" }), {
        status: 200,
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

    expect(result).toEqual({ sent: true, id: "resend-msg-1" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({
      authorization: "Bearer test-resend-api-key",
      "content-type": "application/json",
    });
    const body = JSON.parse(String(init.body)) as {
      from: string;
      to: string[];
      subject: string;
      html: string;
      text?: string;
    };
    expect(body.from).toBe("COAX Test <no-reply@example.com>");
    expect(body.to).toEqual(["patient@example.com", "second@example.com"]);
    expect(body.subject).toBe("Appointment Injected");
    expect(body.html).toBe("<p>Hello</p>");
    expect(body.text).toBe("Hello");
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
    expect(result.reason).not.toContain("test-resend-api-key");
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
        new Response(JSON.stringify({ id: "resend-msg-2" }), {
          status: 200,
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
    expect(status.providerId).toBe("resend-msg-2");
  });
});
