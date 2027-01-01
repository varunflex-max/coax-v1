import { NextResponse, type NextRequest } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import {
  getMissingProductionEnvVars,
  getPublicEnv,
  getSupabaseCookieOptions,
} from "@/lib/env";

/**
 * Extracts a clinic subdomain slug from the Host header when present.
 * Example: brightsmile.coax.com -> "brightsmile"
 */
export function extractClinicSlug(host: string, rootDomain: string): string | null {
  const hostname = host.split(":")[0]?.toLowerCase() ?? "";
  if (
    !hostname ||
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === rootDomain ||
    hostname === `www.${rootDomain}` ||
    hostname === `app.${rootDomain}`
  ) {
    return null;
  }

  const suffix = `.${rootDomain}`;
  if (hostname.endsWith(suffix)) {
    const subdomain = hostname.slice(0, -suffix.length);
    if (subdomain && !subdomain.includes(".")) {
      return subdomain;
    }
  }

  return null;
}

/**
 * Accepts a client-supplied request id only when it is a short, log-safe token;
 * otherwise generates a fresh UUID. Prevents log/header injection and
 * unbounded header reflection through the echoed `x-request-id` response.
 */
export function resolveRequestId(raw: string | null | undefined): string {
  const trimmed = raw?.trim();
  if (trimmed && /^[A-Za-z0-9._:-]{1,64}$/.test(trimmed)) {
    return trimmed;
  }
  return crypto.randomUUID();
}

/**
 * Builds the per-request Content-Security-Policy. Scripts are nonce-bound with
 * 'strict-dynamic' so Next.js inline bootstrap scripts and dynamically loaded
 * Razorpay scripts are trusted without granting 'unsafe-inline'. 'unsafe-eval'
 * is retained for the dev server only. style-src keeps 'unsafe-inline' because
 * React inline style attributes cannot be nonced.
 */
export function buildContentSecurityPolicy(nonce: string): string {
  const isProduction = process.env.NODE_ENV === "production";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isProduction ? "" : " 'unsafe-eval'"} https://checkout.razorpay.com https://checkout-static.razorpay.com https://checkout-static-next.razorpay.com`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: https:",
    "connect-src 'self' https://api.razorpay.com https://lumberjack.razorpay.com wss://*.supabase.co https://*.supabase.co",
    "frame-src 'self' https://api.razorpay.com https://checkout.razorpay.com",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    ...(isProduction ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

export async function middleware(request: NextRequest) {
  const requestId = resolveRequestId(request.headers.get("x-request-id"));
  const nonce = crypto.randomUUID().replace(/-/g, "");
  const csp = buildContentSecurityPolicy(nonce);
  const pathname = request.nextUrl.pathname;

  // Fail closed in production when core configuration is missing, but keep
  // health probes reachable so operators can diagnose the outage.
  const isHealthProbe =
    pathname === "/api/health" || pathname === "/api/health/ready";
  const missingProductionEnv =
    process.env.NODE_ENV === "production" && !isHealthProbe
      ? getMissingProductionEnvVars()
      : [];
  if (missingProductionEnv.length > 0) {
    console.error(
      `Missing required production configuration: ${missingProductionEnv.join(", ")}.`,
    );
    const unavailable = NextResponse.json(
      { ok: false, reason: "configuration_incomplete" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
    unavailable.headers.set("x-request-id", requestId);
    unavailable.headers.set("Content-Security-Policy", csp);
    return unavailable;
  }

  const env = getPublicEnv();
  const host = request.headers.get("host") ?? "";
  const slug = extractClinicSlug(host, env.NEXT_PUBLIC_ROOT_DOMAIN);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const applyResponseHeaders = (res: NextResponse) => {
    res.headers.set("x-request-id", requestId);
    res.headers.set("Content-Security-Policy", csp);
  };

  let response = NextResponse.next({ request: { headers: requestHeaders } });
  applyResponseHeaders(response);

  // Refresh Supabase session cookies when Supabase is configured and a session cookie exists.
  const hasSupabaseCookie = request.cookies
    .getAll()
    .some((c) => c.name.startsWith("sb-"));

  if (
    hasSupabaseCookie &&
    env.NEXT_PUBLIC_SUPABASE_URL &&
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    const supabase = createServerClient(
      env.NEXT_PUBLIC_SUPABASE_URL,
      env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      {
        cookieOptions: getSupabaseCookieOptions(),
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(
            cookiesToSet: {
              name: string;
              value: string;
              options?: CookieOptions;
            }[],
          ) {
            cookiesToSet.forEach(({ name, value }) =>
              request.cookies.set(name, value),
            );
            const cookieHeader = request.cookies
              .getAll()
              .map((cookie) => `${cookie.name}=${cookie.value}`)
              .join("; ");
            if (cookieHeader) {
              requestHeaders.set("cookie", cookieHeader);
            } else {
              requestHeaders.delete("cookie");
            }
            response = NextResponse.next({
              request: { headers: requestHeaders },
            });
            applyResponseHeaders(response);
            cookiesToSet.forEach(({ name, value, options }) =>
              response.cookies.set(name, value, options),
            );
          },
        },
      },
    );
    await supabase.auth.getUser();
  }

  // Never rewrite API or framework paths: admin screens fetch /api/* from
  // the subdomain origin, and /site/<slug>/api/* would 404 every call.
  if (
    slug &&
    !request.nextUrl.pathname.startsWith("/site/") &&
    !request.nextUrl.pathname.startsWith("/api/") &&
    !request.nextUrl.pathname.startsWith("/_next/")
  ) {
    const rewriteUrl = request.nextUrl.clone();
    rewriteUrl.pathname = `/site/${slug}${request.nextUrl.pathname}`;
    const rewriteResponse = NextResponse.rewrite(rewriteUrl, {
      headers: response.headers,
      request: { headers: requestHeaders },
    });
    applyResponseHeaders(rewriteResponse);
    // Carry refreshed Supabase auth cookies onto the rewritten response;
    // otherwise a subdomain request would drop the rotated session cookies.
    for (const cookie of response.cookies.getAll()) {
      rewriteResponse.cookies.set(cookie);
    }
    if (
      rewriteUrl.pathname.includes("/admin") ||
      rewriteUrl.pathname.includes("/patient")
    ) {
      rewriteResponse.headers.set(
        "Cache-Control",
        "no-store, no-cache, must-revalidate, private",
      );
      rewriteResponse.headers.set("Pragma", "no-cache");
    }
    return rewriteResponse;
  }

  const path = request.nextUrl.pathname;
  if (
    path.startsWith("/api/clinics/") ||
    path.startsWith("/api/onboarding/") ||
    path.startsWith("/api/platform-admin/") ||
    path.startsWith("/api/auth/") ||
    path.startsWith("/api/legal/") ||
    path.includes("/admin") ||
    path.includes("/patient")
  ) {
    response.headers.set(
      "Cache-Control",
      "no-store, no-cache, must-revalidate, private",
    );
    response.headers.set("Pragma", "no-cache");
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|sw\\.js|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
