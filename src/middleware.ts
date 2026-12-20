import { NextResponse, type NextRequest } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { getPublicEnv, getSupabaseCookieOptions } from "@/lib/env";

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

export async function middleware(request: NextRequest) {
  const env = getPublicEnv();
  const host = request.headers.get("host") ?? "";
  const slug = extractClinicSlug(host, env.NEXT_PUBLIC_ROOT_DOMAIN);
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();

  let response = NextResponse.next({ request });
  response.headers.set("x-request-id", requestId);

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
            response = NextResponse.next({ request });
            response.headers.set("x-request-id", requestId);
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
      request: { headers: request.headers },
    });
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
