import { describe, expect, it, vi } from "vitest";
import { GET as healthGet } from "@/app/api/health/route";
import { GET as platformMetricsGet } from "@/app/api/platform-admin/metrics/route";
import { logApiEvent, redactSensitiveFields } from "@/server/logging/api-logger";

describe("Stage 15 Monitoring, Logging & Health Checks", () => {
  it("redacts sensitive PII, clinical notes, and credentials from logs", () => {
    const sanitized = redactSensitiveFields({
      endpoint: "/api/clinics/c1/patients",
      status: 200,
      password: "secret-password",
      authorization: "Bearer xyz",
      patientEmail: "patient@example.com",
      soapSubjective: "Toothache",
      allergies: "Penicillin",
      nested: {
        apiKey: "re_12345",
        durationMs: 42,
      },
    });

    expect(sanitized.endpoint).toBe("/api/clinics/c1/patients");
    expect(sanitized.password).toBe("[REDACTED]");
    expect(sanitized.authorization).toBe("[REDACTED]");
    expect(sanitized.patientEmail).toBe("[REDACTED]");
    expect(sanitized.soapSubjective).toBe("[REDACTED]");
    expect(sanitized.allergies).toBe("[REDACTED]");
    expect((sanitized.nested as Record<string, unknown>).apiKey).toBe("[REDACTED]");
    expect((sanitized.nested as Record<string, unknown>).durationMs).toBe(42);
  });

  it("emits structured JSON logs with appropriate severity levels", () => {
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      logApiEvent({
        endpoint: "/api/health",
        method: "GET",
        status: 200,
        durationMs: 3,
        requestId: "req-1",
      });
      logApiEvent({
        endpoint: "/api/clinics/c1/patients",
        method: "GET",
        status: 401,
        durationMs: 5,
        requestId: "req-2",
      });
      logApiEvent({
        endpoint: "/api/webhooks/razorpay",
        method: "POST",
        status: 500,
        durationMs: 12,
        requestId: "req-3",
        errorCategory: "INTERNAL_ERROR",
      });

      expect(infoSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(errSpy).toHaveBeenCalledTimes(1);
    } finally {
      infoSpy.mockRestore();
      warnSpy.mockRestore();
      errSpy.mockRestore();
    }
  });

  it("serves liveness on /api/health and rejects unauthenticated /api/platform-admin/metrics", async () => {
    const healthRes = await healthGet();
    expect(healthRes.status).toBe(200);
    const healthJson = await healthRes.json();
    expect(healthJson.ok).toBe(true);

    const metricsRes = await platformMetricsGet();
    expect(metricsRes.status).toBe(401);
  });
});
