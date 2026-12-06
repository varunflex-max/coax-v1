import { createHmac } from "crypto";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { GET as exportGet } from "@/app/api/clinics/[clinicId]/export/route";
import { POST as ownerPost } from "@/app/api/onboarding/owner/route";
import { verifyRazorpayPaymentSignature } from "@/lib/razorpay/client";
import { isWithinThirtyDayExportWindow } from "@/modules/subscriptions/service";

const VALID_UUID = "11111111-1111-4111-8111-111111111111";

describe("Stage 12 Security & Performance Verification", () => {
  it("verifies Razorpay payment HMAC-SHA256 signatures accurately", () => {
    const secret = "rzp_test_secret_abc";
    const orderId = "order_12345";
    const paymentId = "pay_67890";
    const validSig = createHmac("sha256", secret)
      .update(`${orderId}|${paymentId}`)
      .digest("hex");

    expect(
      verifyRazorpayPaymentSignature({
        orderId,
        paymentId,
        signature: validSig,
        keySecret: secret,
      }),
    ).toBe(true);

    expect(
      verifyRazorpayPaymentSignature({
        orderId: "order_tampered",
        paymentId,
        signature: validSig,
        keySecret: secret,
      }),
    ).toBe(false);

    expect(
      verifyRazorpayPaymentSignature({
        orderId,
        paymentId,
        signature: "bad_sig",
        keySecret: secret,
      }),
    ).toBe(false);
  });

  it("enforces the 30-day post-expiry/cancellation data export window", () => {
    const now = new Date("2026-12-05T00:00:00Z");

    expect(
      isWithinThirtyDayExportWindow({
        status: "active",
        planType: "monthly",
        trialEndsAt: null,
        currentPeriodEnd: "2027-01-05T00:00:00Z",
        updatedAt: null,
        now,
      }),
    ).toBe(true);

    // 15 days after cancellation -> allowed
    expect(
      isWithinThirtyDayExportWindow({
        status: "cancelled",
        planType: "monthly",
        trialEndsAt: null,
        currentPeriodEnd: "2026-11-20T00:00:00Z",
        updatedAt: null,
        now,
      }),
    ).toBe(true);

    // 31 days after expiry -> blocked
    expect(
      isWithinThirtyDayExportWindow({
        status: "locked",
        planType: "trial",
        trialEndsAt: "2026-11-03T00:00:00Z",
        currentPeriodEnd: null,
        updatedAt: null,
        now,
      }),
    ).toBe(false);
  });

  it("rejects unauthenticated requests to /export and verify_payment", async () => {
    const exportRes = await exportGet(
      new NextRequest(`http://localhost:3000/api/clinics/${VALID_UUID}/export`),
      { params: Promise.resolve({ clinicId: VALID_UUID }) },
    );
    expect(exportRes.status).toBe(401);

    const verifyRes = await ownerPost(
      new NextRequest("http://localhost:3000/api/onboarding/owner", {
        method: "POST",
        body: JSON.stringify({
          action: "verify_payment",
          razorpayOrderId: "order_1",
          razorpayPaymentId: "pay_1",
          razorpaySignature: "invalid_sig_12345",
          planType: "monthly",
          clinicLimit: 1,
        }),
      }),
    );
    expect(verifyRes.status).toBe(401);
  });

  it("contains Stage 12 audit immutability trigger and composite indexes in 0005", () => {
    const sql = fs.readFileSync(
      path.resolve(
        process.cwd(),
        "supabase/migrations/0005_stage12_security_and_performance.sql",
      ),
      "utf8",
    );
    expect(sql).toContain("prevent_audit_log_mutation");
    expect(sql).toContain("REVOKE UPDATE, DELETE ON public.clinic_activity_logs");
    expect(sql).toContain("idx_appointments_clinic_status_starts");
    expect(sql).toContain("idx_schedule_requests_clinic_status_starts");
    expect(sql).toContain("idx_dentist_schedules_lookup");
    expect(sql).toContain("idx_staff_codes_clinic_created");
  });
});
