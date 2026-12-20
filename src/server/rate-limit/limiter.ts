import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { AppError } from "@/server/errors/app-error";
import { logApiEvent } from "@/server/logging/api-logger";

export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
}

const memoryBuckets = new Map<string, { count: number; resetAt: number }>();

/** Cleanup interval (5 minutes) for long-running processes; no-op in serverless. */
let cleanupInterval: ReturnType<typeof setInterval> | null = null;
function startMemoryCleanup() {
  if (cleanupInterval) return;
  cleanupInterval = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of memoryBuckets.entries()) {
      if (v.resetAt <= now) memoryBuckets.delete(k);
    }
    // Stop interval if map is empty to avoid idle timers
    if (memoryBuckets.size === 0 && cleanupInterval) {
      clearInterval(cleanupInterval);
      cleanupInterval = null;
    }
  }, 5 * 60_000);
  // Don't prevent process exit in Node
  cleanupInterval.unref?.();
}

function checkInMemoryRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
): RateLimitDecision {
  const now = Date.now();
  startMemoryCleanup();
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

    if (rpcErr) {
      logRateLimitFallback("rpc_error", rpcErr.code);
    }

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

    // RPC unavailable or malformed response: fall back to the in-memory
    // limiter. The previous select-then-update fallback against
    // rate_limits was NOT atomic — concurrent requests could all read the
    // same count and slip past the limit — so it was removed. The atomic
    // check_rate_limit RPC (migration 0006) is the only durable path.
    return checkInMemoryRateLimit(key, maxRequests, windowMs);
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    logRateLimitFallback(
      "unexpected_error",
      err instanceof Error ? err.name : "unknown",
    );
    return checkInMemoryRateLimit(key, maxRequests, windowMs);
  }
}

/**
 * Emits a sanitized warning when the durable limiter degrades to in-memory
 * fallback, without logging the limiter key (which may contain an IP).
 */
function logRateLimitFallback(reason: string, code?: string): void {
  logApiEvent({
    severity: "WARN",
    endpoint: "/internal/rate-limit",
    method: "RPC",
    status: 200,
    durationMs: 0,
    errorCategory: code ? `${reason}:${code}` : reason,
  });
}
