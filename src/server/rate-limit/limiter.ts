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
 * Fails closed when the durable limiter is configured but unavailable, so an
 * RPC outage cannot silently downgrade limits to per-isolate memory. The
 * in-memory limiter is used when Supabase env vars are absent (unit tests
 * and local non-Supabase development) OR when the Supabase URL is a
 * placeholder/test URL that cannot be reached.
 */
function isPlaceholderSupabaseUrl(url: string | undefined): boolean {
  if (!url) return true;
  return url.includes("placeholder");
}

function isTestMode(): boolean {
  // Never treat CI=true as a rate-limit bypass in runtime code.
  // Allow Playwright/test-placeholder mode only when explicit placeholder
  // credentials are configured AND we are NOT in production.
  // Production MUST NEVER fall back to in-memory rate limiting.
  if (process.env.NODE_ENV === "production") {
    return false;
  }
  return (
    (process.env.PLAYWRIGHT_TEST === "true" &&
      isPlaceholderSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL)) ||
    (process.env.SUPABASE_SERVICE_ROLE_KEY?.includes("placeholder") === true)
  );
}

export async function checkRateLimit(
  key: string,
  maxRequests = 10,
  windowMs = 60_000,
): Promise<RateLimitDecision> {
  // In test mode (CI, Playwright), always use in-memory rate limiting
  // to avoid RPC calls to placeholder/non-existent databases
  if (isTestMode()) {
    return checkInMemoryRateLimit(key, maxRequests, windowMs);
  }

  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY ||
    isPlaceholderSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL)
  ) {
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
      // If the RPC function doesn't exist (SQLSTATE 42883 or Supabase "NOT_FOUND"),
      // fall back to in-memory ONLY in non-production environments.
      // In production, fail closed to prevent silent degradation of distributed rate limiting.
      const isMissingFunctionError =
        rpcErr.code === "42883" || rpcErr.code === "NOT_FOUND";
      const isProduction = process.env.NODE_ENV === "production";
      if (isMissingFunctionError && !isProduction) {
        logRateLimitFallback("rpc_missing_function", rpcErr.code, 200);
        return checkInMemoryRateLimit(key, maxRequests, windowMs);
      }
      if (isMissingFunctionError && isProduction) {
        logRateLimitFallback("rpc_missing_function_production_fail_closed", rpcErr.code, 500);
        throw new AppError(
          "INTERNAL_ERROR",
          "Request protection is temporarily unavailable. Please try again.",
        );
      }
      logRateLimitFallback("rpc_error", rpcErr.code, 500);
      throw new AppError(
        "INTERNAL_ERROR",
        "Request protection is temporarily unavailable. Please try again.",
      );
    }

    if (Array.isArray(rpcData) && rpcData[0]) {
      const row = rpcData[0] as { allowed: boolean; remaining: number };
      if (!row.allowed) {
        throw new AppError(
          "RATE_LIMITED",
          "Too many attempts. Please wait a moment and try again.",
        );
      }
      return { allowed: true, remaining: row.remaining };
    }

    // Malformed RPC response: fail closed rather than falling back to the
    // non-durable per-isolate bucket while the database is misbehaving.
    logRateLimitFallback("malformed_response", undefined, 500);
    throw new AppError(
      "INTERNAL_ERROR",
      "Request protection is temporarily unavailable. Please try again.",
    );
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    logRateLimitFallback(
      "unexpected_error",
      err instanceof Error ? err.name : "unknown",
      500,
    );
    throw new AppError(
      "INTERNAL_ERROR",
      "Request protection is temporarily unavailable. Please try again.",
    );
  }
}

/**
 * Emits a sanitized warning when the durable limiter degrades to in-memory
 * fallback or fails closed, without logging the limiter key (which may contain an IP).
 */
function logRateLimitFallback(
  reason: string,
  code?: string,
  status = 200,
): void {
  logApiEvent({
    severity: status >= 500 ? "ERROR" : "WARN",
    endpoint: "/internal/rate-limit",
    method: "RPC",
    status,
    durationMs: 0,
    errorCategory: code ? `${reason}:${code}` : reason,
  });
}
