import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { AppError } from "@/server/errors/app-error";

export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
}

const memoryBuckets = new Map<string, { count: number; resetAt: number }>();

function checkInMemoryRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
): RateLimitDecision {
  const now = Date.now();
  if (memoryBuckets.size > 500) {
    for (const [k, v] of memoryBuckets.entries()) {
      if (v.resetAt <= now) memoryBuckets.delete(k);
    }
  }
  const existing = memoryBuckets.get(key);

  if (!existing || existing.resetAt <= now) {
    memoryBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: maxRequests - 1 };
  }

  if (existing.count >= maxRequests) {
    throw new AppError(
      "RATE_LIMITED",
      "Too many attempts. Please wait a moment and try again.",
    );
  }

  existing.count += 1;
  return { allowed: true, remaining: maxRequests - existing.count };
}

/**
 * Persistent PostgreSQL rate limiter backed by `public.rate_limits` (BUG-009B).
 * Falls back to in-memory sliding window when Supabase service role is unavailable (e.g. unit tests).
 */
export async function checkRateLimit(
  key: string,
  maxRequests = 10,
  windowMs = 60_000,
): Promise<RateLimitDecision> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return checkInMemoryRateLimit(key, maxRequests, windowMs);
  }

  try {
    const admin = createSupabaseAdminClient();
    const { data: rpcData, error: rpcErr } = await admin.rpc(
      "check_rate_limit",
      {
        p_key: key,
        p_max_requests: maxRequests,
        p_window_ms: windowMs,
      },
    );

    if (!rpcErr && Array.isArray(rpcData) && rpcData[0]) {
      const row = rpcData[0] as { allowed: boolean; remaining: number };
      if (!row.allowed) {
        throw new AppError(
          "RATE_LIMITED",
          "Too many attempts. Please wait a moment and try again.",
        );
      }
      return { allowed: true, remaining: row.remaining };
    }

    const now = new Date();
    const nextReset = new Date(now.getTime() + windowMs).toISOString();

    const { data: existing, error: selectErr } = await admin
      .from("rate_limits")
      .select("key, request_count, window_reset_at")
      .eq("key", key)
      .maybeSingle();

    if (selectErr) {
      return checkInMemoryRateLimit(key, maxRequests, windowMs);
    }

    if (!existing || new Date(existing.window_reset_at).getTime() <= now.getTime()) {
      await admin.from("rate_limits").upsert(
        {
          key,
          request_count: 1,
          window_reset_at: nextReset,
        },
        { onConflict: "key" },
      );
      return { allowed: true, remaining: maxRequests - 1 };
    }

    if (existing.request_count >= maxRequests) {
      throw new AppError(
        "RATE_LIMITED",
        "Too many attempts. Please wait a moment and try again.",
      );
    }

    const nextCount = existing.request_count + 1;
    await admin
      .from("rate_limits")
      .update({ request_count: nextCount })
      .eq("key", key);

    return { allowed: true, remaining: Math.max(0, maxRequests - nextCount) };
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    return checkInMemoryRateLimit(key, maxRequests, windowMs);
  }
}
