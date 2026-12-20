import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { assertSameOrigin, getClientIp } from "@/server/http/request";
import { checkRateLimit } from "@/server/rate-limit/limiter";

const webVitalSchema = z.object({
  name: z.enum(["LCP", "INP", "CLS", "FCP", "TTFB"]),
  value: z.number().finite().nonnegative().max(120_000),
  rating: z.enum(["good", "needs-improvement", "poor"]),
});

/**
 * Lightweight zero-PII Core Web Vitals ingest endpoint.
 * Writes structured JSON to stdout for Cloudflare Workers Logs / Logpush
 * without storing user identifiers or adding database write load.
 */
export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const ip = getClientIp(request);
    await checkRateLimit(`vitals:${ip}`, 60, 60_000);

    const parsed = webVitalSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }

    console.info(
      JSON.stringify({
        type: "web_vital",
        metric: parsed.data.name,
        value: Math.round(parsed.data.value * 1000) / 1000,
        rating: parsed.data.rating,
        timestamp: new Date().toISOString(),
      }),
    );

    return new NextResponse(null, {
      status: 204,
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return new NextResponse(null, {
      status: 204,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
