import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  calculateMidCycleUpgradeUsd,
  parseUpgradeFromClinicLimit,
  resolveMidCycleUpgradePricing,
} from "@/modules/subscriptions/service";

function readRepoFile(relPath: string): string {
  return fs
    .readFileSync(path.resolve(process.cwd(), relPath), "utf8")
    .replace(/\r\n/g, "\n");
}

describe("upgrade fromClinicLimit parsing and pricing resolution", () => {
  it("parses valid fromClinicLimit notes and rejects invalid values", () => {
    expect(parseUpgradeFromClinicLimit("1")).toBe(1);
    expect(parseUpgradeFromClinicLimit(" 4 ")).toBe(4);
    expect(parseUpgradeFromClinicLimit(3)).toBe(3);

    expect(parseUpgradeFromClinicLimit("0")).toBeNull();
    expect(parseUpgradeFromClinicLimit("5")).toBeNull();
    expect(parseUpgradeFromClinicLimit("6")).toBeNull();
    expect(parseUpgradeFromClinicLimit("2.5")).toBeNull();
    expect(parseUpgradeFromClinicLimit("abc")).toBeNull();
    expect(parseUpgradeFromClinicLimit("")).toBeNull();
    expect(parseUpgradeFromClinicLimit(undefined)).toBeNull();
    expect(parseUpgradeFromClinicLimit(null)).toBeNull();
  });

  it("uses current clinic_limit when pending matches, including legacy orders without a note", () => {
    const result = resolveMidCycleUpgradePricing({
      planType: "monthly",
      currentClinicLimit: 1,
      pendingClinicLimit: 2,
      requestedClinicLimit: 2,
      noteFromClinicLimit: undefined,
    });
    expect(result).toEqual({
      ok: true,
      fromClinicLimit: 1,
      differenceUsd: 20,
    });

    const withMatchingNote = resolveMidCycleUpgradePricing({
      planType: "monthly",
      currentClinicLimit: 1,
      pendingClinicLimit: 2,
      requestedClinicLimit: 2,
      noteFromClinicLimit: "1",
    });
    expect(withMatchingNote.ok).toBe(true);
  });

  it("rejects a stale fromClinicLimit note when the pending tier matches", () => {
    const result = resolveMidCycleUpgradePricing({
      planType: "monthly",
      currentClinicLimit: 2,
      pendingClinicLimit: 3,
      requestedClinicLimit: 3,
      noteFromClinicLimit: "1",
    });
    expect(result).toEqual({ ok: false, reason: "stale_from_limit" });
  });

  it("re-prices already-applied retries from the order note and rejects missing/invalid notes", () => {
    const result = resolveMidCycleUpgradePricing({
      planType: "monthly",
      currentClinicLimit: 3,
      pendingClinicLimit: null,
      requestedClinicLimit: 3,
      noteFromClinicLimit: "1",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.fromClinicLimit).toBe(1);
      expect(result.differenceUsd).toBe(
        calculateMidCycleUpgradeUsd({
          planType: "monthly",
          currentClinicLimit: 1,
          requestedClinicLimit: 3,
        }),
      );
      expect(result.differenceUsd).toBe(40);
    }

    expect(
      resolveMidCycleUpgradePricing({
        planType: "monthly",
        currentClinicLimit: 3,
        pendingClinicLimit: null,
        requestedClinicLimit: 3,
        noteFromClinicLimit: undefined,
      }),
    ).toEqual({ ok: false, reason: "missing_from_limit" });

    expect(
      resolveMidCycleUpgradePricing({
        planType: "monthly",
        currentClinicLimit: 3,
        pendingClinicLimit: null,
        requestedClinicLimit: 3,
        noteFromClinicLimit: "not-a-number",
      }),
    ).toEqual({ ok: false, reason: "missing_from_limit" });
  });

  it("uses a valid order note to price duplicate/superseded orders when pending differs or is cleared", () => {
    const pendingDiffers = resolveMidCycleUpgradePricing({
      planType: "monthly",
      currentClinicLimit: 2,
      pendingClinicLimit: 4,
      requestedClinicLimit: 3,
      noteFromClinicLimit: "2",
    });
    expect(pendingDiffers).toEqual({
      ok: true,
      fromClinicLimit: 2,
      differenceUsd: 20,
    });

    const pendingCleared = resolveMidCycleUpgradePricing({
      planType: "monthly",
      currentClinicLimit: 1,
      pendingClinicLimit: null,
      requestedClinicLimit: 2,
      noteFromClinicLimit: "1",
    });
    expect(pendingCleared).toEqual({
      ok: true,
      fromClinicLimit: 1,
      differenceUsd: 20,
    });

    expect(
      resolveMidCycleUpgradePricing({
        planType: "monthly",
        currentClinicLimit: 1,
        pendingClinicLimit: 3,
        requestedClinicLimit: 2,
        noteFromClinicLimit: undefined,
      }),
    ).toEqual({ ok: false, reason: "pending_limit_mismatch" });

    expect(
      resolveMidCycleUpgradePricing({
        planType: "monthly",
        currentClinicLimit: 1,
        pendingClinicLimit: null,
        requestedClinicLimit: 2,
        noteFromClinicLimit: undefined,
      }),
    ).toEqual({ ok: false, reason: "pending_limit_mismatch" });
  });

  it("rejects non-increasing fromClinicLimit notes", () => {
    expect(
      resolveMidCycleUpgradePricing({
        planType: "monthly",
        currentClinicLimit: 2,
        pendingClinicLimit: 2,
        requestedClinicLimit: 2,
        noteFromClinicLimit: "2",
      }),
    ).toEqual({ ok: false, reason: "non_increasing_upgrade" });

    expect(
      resolveMidCycleUpgradePricing({
        planType: "monthly",
        currentClinicLimit: 4,
        pendingClinicLimit: null,
        requestedClinicLimit: 3,
        noteFromClinicLimit: "3",
      }),
    ).toEqual({ ok: false, reason: "stale_from_limit" });
  });
});

describe("atomic billing fulfillment migration and callers", () => {
  const migration = readRepoFile(
    "supabase/migrations/0016_atomic_billing_fulfillment.sql",
  );
  const service = readRepoFile("src/modules/subscriptions/service.ts");
  const webhook = readRepoFile("src/app/api/webhooks/razorpay/route.ts");

  it("adds payments.applied and defines hardened service_role-only RPCs", () => {
    expect(migration).toContain(
      "ADD COLUMN IF NOT EXISTS applied BOOLEAN NOT NULL DEFAULT true",
    );
    expect(migration).toContain("FUNCTION public.fulfill_subscription_payment(");
    expect(migration).toContain("FUNCTION public.fulfill_upgrade_payment(");
    expect(migration).toContain("SECURITY DEFINER");
    expect(migration).toContain("SET search_path = public, pg_temp");
    expect(migration).toContain(
      "REVOKE ALL ON FUNCTION public.fulfill_subscription_payment(uuid, text, integer, text, text, integer)",
    );
    expect(migration).toContain(
      "REVOKE ALL ON FUNCTION public.fulfill_upgrade_payment(uuid, uuid, integer, text, text, integer)",
    );
    expect(migration).toContain(
      "GRANT EXECUTE ON FUNCTION public.fulfill_subscription_payment(uuid, text, integer, text, text, integer)\n  TO service_role;",
    );
    expect(migration).toContain(
      "GRANT EXECUTE ON FUNCTION public.fulfill_upgrade_payment(uuid, uuid, integer, text, text, integer)\n  TO service_role;",
    );
    expect(migration).not.toMatch(/GRANT[^;]*TO\s+(anon|authenticated|PUBLIC)/i);

    // Owner SELECT on public.payments (RLS policy) must remain available while
    // direct client writes stay revoked.
    expect(migration).toContain(
      "REVOKE INSERT, UPDATE, DELETE ON public.payments FROM anon, authenticated;",
    );
    expect(migration).not.toMatch(/^\s*REVOKE[^\n]*SELECT[^\n]*public\.payments/im);
    expect(migration).not.toMatch(/REVOKE ALL ON TABLE public\.payments/i);

    // Atomic payment redemption marker keyed by payment:<id>.
    expect(migration).toContain("'payment:' || p_razorpay_payment_id");
    expect(migration).toContain("'payment.verified'");
    expect(migration).toContain("EXCEPTION WHEN unique_violation THEN");
    // Paid-but-unapplied upgrade orders are recorded with applied=false.
    expect(migration).toContain("'unapplied'");
    expect(migration).toContain("false\n  );");
    // Row locks and end-of-month clamping in SQL.
    expect(migration).toContain("FOR UPDATE");
    expect(migration).toContain("ON CONFLICT (owner_user_id) DO NOTHING");
    expect(migration).toContain("date_trunc('month'");
  });

  it("service uses both RPCs and never trusts order.amount as expectedAmountCents", () => {
    expect(service).toContain('admin.rpc(\n      "fulfill_upgrade_payment"');
    expect(service).toContain('admin.rpc(\n    "fulfill_subscription_payment"');
    expect(service).not.toContain("expectedAmountCents = order.amount");
    expect(service).toContain("resolveMidCycleUpgradePricing");
    expect(service).toContain("noteFromClinicLimit: notes.fromClinicLimit");
    expect(service).toContain("expectedAmountCents = pricing.differenceUsd * 100");
    expect(service).not.toContain("activateOwnerSubscriptionPeriod(admin, {");
    expect(service).not.toContain("releasePaymentRedemption(admin, paymentEventId)");
  });

  it("direct verify rejects inactive or expired subscriptions before upgrade fulfillment", () => {
    const verifySection = service.slice(
      service.indexOf("export async function verifyAndActivateSubscriptionPayment"),
    );
    expect(verifySection).toContain(
      "Only active, unexpired paid subscriptions can upgrade mid-cycle. Start or renew a plan first.",
    );
    expect(verifySection).toContain('sub.status !== "active"');
    expect(verifySection).toContain("periodEndMs <= Date.now()");
  });

  it("upgrade checkout records fromClinicLimit and rejects any existing pending upgrade", () => {
    expect(service).toContain('fromClinicLimit: String(sub.clinic_limit)');
    const checkoutSection = service.slice(
      service.indexOf("export async function createMidCycleUpgradeCheckout"),
      service.indexOf("export async function recordSubscriptionPayment"),
    );
    expect(checkoutSection).toContain(
      "sub.pending_clinic_limit !== null &&\n    sub.pending_clinic_limit !== undefined",
    );
    expect(checkoutSection).toContain(
      "A clinic tier upgrade checkout is already pending.",
    );
    expect(service).toContain("export async function clearPendingUpgrade()");
  });

  it("recordSubscriptionPayment surfaces persistence errors", () => {
    const recordSection = service.slice(
      service.indexOf("export async function recordSubscriptionPayment"),
      service.indexOf("export async function listOwnerPayments"),
    );
    expect(recordSection).toContain("Unable to record subscription payment.");
    expect(recordSection).toContain("if (error)");
    expect(recordSection).not.toContain("Non-fatal");
  });

  it("webhook requires payment id and calls both atomic RPCs", () => {
    expect(webhook).toContain('reason: "missing_payment_id"');
    expect(webhook).toContain('adminAny.rpc(\n      "fulfill_upgrade_payment"');
    expect(webhook).toContain('adminAny.rpc(\n      "fulfill_subscription_payment"');
    expect(webhook).toContain("resolveMidCycleUpgradePricing");
    expect(webhook).toContain("noteFromClinicLimit: notes.fromClinicLimit");
    expect(webhook).not.toContain("claimPaymentRedemption");
    expect(webhook).not.toContain("recordSubscriptionPayment");
    expect(webhook).not.toContain("activateOwnerSubscriptionPeriod");
  });
});
