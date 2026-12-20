import { describe, expect, it } from "vitest";
import {
  describeSubscriptionLock,
  detectSubscriptionLock,
} from "@/modules/subscriptions/status";

const NOW = new Date("2026-06-15T12:00:00.000Z");

function status(overrides: Partial<Parameters<typeof detectSubscriptionLock>[0]>) {
  return {
    status: "active",
    planType: "monthly",
    trialEndsAt: null,
    currentPeriodEnd: "2026-07-15T00:00:00.000Z",
    ...overrides,
  };
}

describe("subscription lock detection", () => {
  it("treats an in-period paid plan as entitled", () => {
    expect(detectSubscriptionLock(status({}), NOW)).toBeNull();
  });

  it("treats an unexpired trial as entitled", () => {
    expect(
      detectSubscriptionLock(
        status({
          status: "trialing",
          planType: "trial",
          trialEndsAt: "2026-06-20T00:00:00.000Z",
          currentPeriodEnd: null,
        }),
        NOW,
      ),
    ).toBeNull();
  });

  it("locks an expired trial", () => {
    expect(
      detectSubscriptionLock(
        status({
          status: "trialing",
          planType: "trial",
          trialEndsAt: "2026-06-10T00:00:00.000Z",
          currentPeriodEnd: null,
        }),
        NOW,
      ),
    ).toBe("trial_expired");
  });

  it("locks when the paid billing period has ended", () => {
    expect(
      detectSubscriptionLock(
        status({ currentPeriodEnd: "2026-06-01T00:00:00.000Z" }),
        NOW,
      ),
    ).toBe("billing_period_ended");
  });

  it.each([
    ["expired", "subscription_expired"],
    ["cancelled", "subscription_cancelled"],
    ["past_due", "payment_past_due"],
    ["locked", "subscription_locked"],
  ] as const)("locks status %s", (badStatus, reason) => {
    expect(
      detectSubscriptionLock(status({ status: badStatus }), NOW),
    ).toBe(reason);
  });

  it("locks a locked subscription even with a future billing period", () => {
    expect(
      detectSubscriptionLock(
        status({ status: "locked", currentPeriodEnd: "2027-07-15T00:00:00.000Z" }),
        NOW,
      ),
    ).toBe("subscription_locked");
  });

  it("does not lock when a paid period has no end date recorded", () => {
    expect(
      detectSubscriptionLock(status({ currentPeriodEnd: null }), NOW),
    ).toBeNull();
  });

  it("provides owner-facing copy for every lock reason", () => {
    const reasons = [
      "trial_expired",
      "billing_period_ended",
      "payment_past_due",
      "subscription_cancelled",
      "subscription_expired",
      "subscription_locked",
    ] as const;

    for (const reason of reasons) {
      const copy = describeSubscriptionLock(reason);
      expect(copy.title.length).toBeGreaterThan(0);
      expect(copy.body.length).toBeGreaterThan(0);
    }
  });
});
