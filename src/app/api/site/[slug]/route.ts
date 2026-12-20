import { NextRequest, NextResponse } from "next/server";
import { clinicSlugSchema } from "@/lib/validation/common";
import { getPublicClinicWebsite } from "@/modules/website/service";
import { toErrorResponse } from "@/server/errors/app-error";
import { getClientIp } from "@/server/http/request";
import { checkRateLimit } from "@/server/rate-limit/limiter";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  try {
    const { slug } = await context.params;
    const validSlug = clinicSlugSchema.parse(slug);
    const ip = getClientIp(request);
    await checkRateLimit(`public-site:${ip}`, 120, 60_000);
    const data = await getPublicClinicWebsite(validSlug);
    return NextResponse.json(
      { ok: true, data },
      {
        headers: {
          "Cache-Control": data.unavailable
            ? "no-store"
            : "public, s-maxage=60, stale-while-revalidate=300",
        },
      },
    );
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/site/[slug]",
      method: "GET",
    });
  }
}
