import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseAdminClient: () => ({ rpc: mocks.rpc }),
}));

import { checkRateLimit } from "@/server/rate-limit/limiter";

describe("durable rate limiter fail-closed behavior", () => {
  const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  afterEach(() => {
    mocks.rpc.mockReset();
    vi.unstubAllEnvs();
    if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
    if (originalKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = originalKey;
  });

  it("fails closed when the rate-limit RPC returns an error", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service-key";
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "57014" } });

    await expect(
      checkRateLimit("fail-closed-rpc-error", 5, 60_000),
    ).rejects.toMatchObject({ code: "INTERNAL_ERROR" });
  });

  it("fails closed on a malformed RPC response", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service-key";
    mocks.rpc.mockResolvedValue({ data: [], error: null });

    await expect(
      checkRateLimit("fail-closed-malformed", 5, 60_000),
    ).rejects.toMatchObject({ code: "INTERNAL_ERROR" });
  });

  it("fails closed when the RPC throws unexpectedly", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service-key";
    mocks.rpc.mockRejectedValue(new Error("network down"));

    await expect(
      checkRateLimit("fail-closed-throw", 5, 60_000),
    ).rejects.toMatchObject({ code: "INTERNAL_ERROR" });
  });

  it("falls back to in-memory limiter when the RPC function does not exist (SQLSTATE 42883) in non-production", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service-key";
    vi.stubEnv("NODE_ENV", "development");
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "42883" } });

    const result = await checkRateLimit("fallback-42883-nonprod", 5, 60_000);
    expect(result).toEqual({ allowed: true, remaining: 4 });
  });

  it("fails closed on SQLSTATE 42883 in production", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service-key";
    vi.stubEnv("NODE_ENV", "production");
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "42883" } });

    await expect(
      checkRateLimit("fail-closed-42883-prod", 5, 60_000),
    ).rejects.toMatchObject({ code: "INTERNAL_ERROR" });
  });

  it("still enforces the durable allow/deny decision when the RPC succeeds", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service-key";
    mocks.rpc.mockResolvedValue({
      data: [{ allowed: true, remaining: 3 }],
      error: null,
    });
    await expect(
      checkRateLimit("durable-allow", 5, 60_000),
    ).resolves.toEqual({ allowed: true, remaining: 3 });

    mocks.rpc.mockResolvedValue({
      data: [{ allowed: false, remaining: 0 }],
      error: null,
    });
    await expect(
      checkRateLimit("durable-deny", 5, 60_000),
    ).rejects.toMatchObject({ code: "RATE_LIMITED" });
  });
});
