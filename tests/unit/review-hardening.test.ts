import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createRazorpayOrder,
  fetchRazorpayOrder,
} from "@/lib/razorpay/client";
import { AppError } from "@/server/errors/app-error";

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
  process.env.RAZORPAY_KEY_ID = "rzp_test_review";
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

describe("Razorpay server client hardening", () => {
  it("sends an abort signal and maps network failures to a generic 500", async () => {
    const fetchSpy = vi
      .fn()
      .mockRejectedValue(new TypeError("fetch failed"));
    vi.stubGlobal("fetch", fetchSpy);

    await expect(
      createRazorpayOrder({ amountUsd: 59, receipt: "rcpt_1" }),
    ).rejects.toMatchObject({
      code: "INTERNAL_ERROR",
      message: "Unable to reach the Razorpay API.",
      status: 500,
    });

    const init = fetchSpy.mock.calls[0]?.[1] as RequestInit | undefined;
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("maps aborted Razorpay requests to a timeout error", async () => {
    const abortError = new Error("aborted");
    abortError.name = "AbortError";
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(abortError));

    await expect(fetchRazorpayOrder("order_123")).rejects.toMatchObject({
      code: "INTERNAL_ERROR",
      message: "Razorpay request timed out.",
      status: 500,
    });
  });

  it("returns parsed order details on a successful fetch", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            id: "order_123",
            amount: 5900,
            currency: "USD",
            status: "paid",
          }),
          { status: 200 },
        ),
      ),
    );

    await expect(fetchRazorpayOrder("order_123")).resolves.toMatchObject({
      id: "order_123",
      amount: 5900,
      currency: "USD",
      status: "paid",
    });
  });

  it("rejects malformed provider responses without leaking details", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("not-json", { status: 200 })),
    );

    const error = await fetchRazorpayOrder("order_123").catch((err) => err);
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).message).toBe(
      "Unable to read Razorpay order details.",
    );
  });
});
