import { createHmac } from "crypto";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { GET as healthGet } from "@/app/api/health/route";
import { GET as cronGet } from "@/app/api/cron/appointment-reminders/route";
import { POST as razorpayWebhookPost } from "@/app/api/webhooks/razorpay/route";
import { verifyRazorpayWebhookSignature } from "@/lib/razorpay/client";
import { withBoundedRetry } from "@/server/logging/api-logger";

describe("Stage 9 API & third-party integration tests", () => {
  it("verifies Razorpay HMAC-SHA256 webhook signatures accurately", () => {
    const secret = "test_webhook_secret_123";
    const rawBody = JSON.stringify({ event: "subscription.activated" });
    const validSig = createHmac("sha256", secret).update(rawBody).digest("hex");

    expect(
      verifyRazorpayWebhookSignature({
        rawBody,
        signatureHeader: validSig,
        webhookSecret: secret,
      }),
    ).toBe(true);

    expect(
      verifyRazorpayWebhookSignature({
        rawBody,
        signatureHeader: "deadbeef",
        webhookSecret: secret,
      }),
    ).toBe(false);

    expect(
      verifyRazorpayWebhookSignature({
        rawBody: '{"event":"tampered"}',
        signatureHeader: validSig,
        webhookSecret: secret,
      }),
    ).toBe(false);
  });

  it("retries transient failures and stops immediately on permanent errors", async () => {
    let transientAttempts = 0;
    const result = await withBoundedRetry(
      async () => {
        transientAttempts += 1;
        if (transientAttempts < 2) throw new Error("Temporary timeout");
        return "ok";
      },
      { maxAttempts: 3, baseDelayMs: 5 },
    );
    expect(result).toBe("ok");
    expect(transientAttempts).toBe(2);

    let permanentAttempts = 0;
    await expect(
      withBoundedRetry(
        async () => {
          permanentAttempts += 1;
          throw new Error("Validation error");
        },
        { maxAttempts: 3, baseDelayMs: 5, isRetryable: () => false },
      ),
    ).rejects.toThrow("Validation error");
    expect(permanentAttempts).toBe(1);
  });

  it("serves /api/health and rejects unauthorized cron & unsigned webhooks", async () => {
    const healthRes = await healthGet();
    expect(healthRes.status).toBe(200);
    const healthJson = await healthRes.json();
    expect(healthJson.ok).toBe(true);

    const cronReq = new NextRequest("http://localhost:3000/api/cron/appointment-reminders");
    const cronRes = await cronGet(cronReq);
    expect(cronRes.status).toBe(401);

    const webhookReq = new NextRequest("http://localhost:3000/api/webhooks/razorpay", {
      method: "POST",
      body: JSON.stringify({ event: "subscription.charged" }),
    });
    const webhookRes = await razorpayWebhookPost(webhookReq);
    expect(webhookRes.status).toBe(401);
  });
});
