import type { NextRequest } from "next/server";
import { AppError } from "@/server/errors/app-error";

/**
 * Normalizes the caller IP for rate limiting.
 *
 * On Cloudflare Workers `cf-connecting-ip` is set by the edge and cannot be
 * spoofed by the client. `x-forwarded-for` is only used as a fallback (and the
 * right-most entry is taken, since earlier entries are client-controlled).
 */
export function getClientIp(request: NextRequest): string {
  const direct = request.headers.get("cf-connecting-ip")?.trim();
  if (direct) return sanitizeIp(direct);

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return sanitizeIp(realIp);

  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    const candidate = parts[parts.length - 1];
    if (candidate) return sanitizeIp(candidate);
  }

  return "unknown";
}

function sanitizeIp(value: string): string {
  const cleaned = value.replace(/[^a-fA-F0-9:._-]/g, "").slice(0, 64);
  return cleaned || "unknown";
}

/**
 * Pure origin check for state-changing requests. Browsers always send Origin
 * on cross-origin unsafe requests and `Sec-Fetch-Site` on modern browsers;
 * non-browser clients (webhooks, tests, cron) omit them and are allowed to
 * proceed to their own authentication checks.
 */
export function isSameOriginRequest(params: {
  origin: string | null;
  host: string | null;
  secFetchSite: string | null;
}): boolean {
  if (params.secFetchSite?.toLowerCase() === "cross-site") {
    return false;
  }
  if (!params.origin) {
    return true;
  }
  if (params.origin === "null") {
    return false;
  }
  try {
    const parsed = new URL(params.origin);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return false;
    }
    if (!params.host) return false;
    return parsed.host.toLowerCase() === params.host.toLowerCase();
  } catch {
    return false;
  }
}

/**
 * Defense-in-depth CSRF guard for cookie-authenticated mutation endpoints.
 * Rejects requests whose Origin/Host pair or Sec-Fetch-Site indicates a
 * cross-origin browser request.
 */
export function assertSameOrigin(request: NextRequest): void {
  const host = request.headers.get("host") ?? request.nextUrl.host;
  const allowed = isSameOriginRequest({
    origin: request.headers.get("origin"),
    host,
    secFetchSite: request.headers.get("sec-fetch-site"),
  });
  if (!allowed) {
    throw new AppError("FORBIDDEN", "Cross-origin request rejected.");
  }
}

/** Hashes a client IP for privacy-preserving audit metadata. */
export function hashIpForAudit(ip: string): string {
  // Lazy import keeps this module usable from edge-safe contexts that do not
  // need hashing.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { createHash } = require("node:crypto") as typeof import("node:crypto");
  return createHash("sha256").update(`coax-ip:${ip}`).digest("hex");
}
