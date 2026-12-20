import type { MetadataRoute } from "next";

/**
 * Clinic admin screens, auth and API routes are private. The marketing site and
 * every public clinic website under /site/<slug> stay crawlable, because that is
 * how a clinic gets found in search.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/site/"],
        disallow: [
          "/api/",
          "/site/*/admin",
          "/site/*/book",
          "/site/*/patient",
          "/onboarding/",
          "/platform-admin",
        ],
      },
    ],
  };
}
