import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isValidIanaTimeZone, registerClinicSchema } from "@/modules/clinics/service";
import {
  overlaps,
  windowContains,
} from "@/modules/scheduling/slots";
import { fetchRazorpayOrder } from "@/lib/razorpay/client";

describe("clinic registration timezone validation", () => {
  it("accepts resolvable IANA timezones", () => {
    expect(isValidIanaTimeZone("UTC")).toBe(true);
    expect(isValidIanaTimeZone("Asia/Kolkata")).toBe(true);
    expect(isValidIanaTimeZone("America/New_York")).toBe(true);
  });

  it("rejects unresolvable timezone strings", () => {
    expect(isValidIanaTimeZone("Mars/Olympus_Mons")).toBe(false);
    expect(isValidIanaTimeZone("not-a-zone")).toBe(false);
  });

  it("registerClinicSchema rejects an invalid timezone", () => {
    expect(() =>
      registerClinicSchema.parse({
        name: "BrightSmile Dental",
        slug: "brightsmile",
        timezone: "Mars/Olympus_Mons",
      }),
    ).toThrow();
  });

  it("registerClinicSchema accepts a valid timezone and defaults to UTC", () => {
    const parsed = registerClinicSchema.parse({
      name: "BrightSmile Dental",
      slug: "brightsmile",
      timezone: "Asia/Kolkata",
    });
    expect(parsed.timezone).toBe("Asia/Kolkata");

    const defaulted = registerClinicSchema.parse({
      name: "BrightSmile Dental",
      slug: "brightsmile",
    });
    expect(defaulted.timezone).toBe("UTC");
  });
});

describe("scheduling window helpers", () => {
  it("windowContains includes exact boundaries", () => {
    const working = { startMinutes: 9 * 60, endMinutes: 17 * 60 };
    expect(
      windowContains(working, { startMinutes: 9 * 60, endMinutes: 17 * 60 }),
    ).toBe(true);
    expect(
      windowContains(working, { startMinutes: 10 * 60, endMinutes: 11 * 60 }),
    ).toBe(true);
  });

  it("windowContains rejects windows spilling outside working hours", () => {
    const working = { startMinutes: 9 * 60, endMinutes: 17 * 60 };
    expect(
      windowContains(working, { startMinutes: 8 * 60 + 59, endMinutes: 10 * 60 }),
    ).toBe(false);
    expect(
      windowContains(working, { startMinutes: 16 * 60, endMinutes: 17 * 60 + 1 }),
    ).toBe(false);
  });

  it("overlaps treats back-to-back windows as non-overlapping", () => {
    const a = { startMinutes: 9 * 60, endMinutes: 10 * 60 };
    const b = { startMinutes: 10 * 60, endMinutes: 11 * 60 };
    expect(overlaps(a, b)).toBe(false);
    expect(overlaps(a, { startMinutes: 9 * 60 + 30, endMinutes: 10 * 60 + 30 })).toBe(true);
  });
});

describe("Razorpay order fetch error mapping", () => {
  const ENV_KEYS = [
    "RAZORPAY_KEY_ID",
    "RAZORPAY_KEY_SECRET",
    "RAZORPAY_WEBHOOK_SECRET",
  ] as const;
  let savedEnv: Record<string, string | undefined> = {};

  beforeEach(() => {
    savedEnv = Object.fromEntries(
      ENV_KEYS.map((key) => [key, process.env[key]]),
    );
    process.env.RAZORPAY_KEY_ID = "rzp_test_hardening";
    process.env.RAZORPAY_KEY_SECRET = "test_secret_value";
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

  it("maps provider HTTP failures to INTERNAL_ERROR, not UNAUTHORIZED", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("{}", { status: 500 })),
    );

    await expect(fetchRazorpayOrder("order_missing")).rejects.toMatchObject({
      code: "INTERNAL_ERROR",
      status: 500,
    });
  });
});
