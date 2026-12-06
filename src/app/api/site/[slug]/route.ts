import { NextRequest, NextResponse } from "next/server";
import { getPublicClinicWebsite } from "@/modules/website/service";
import { toErrorResponse } from "@/server/errors/app-error";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  try {
    const { slug } = await context.params;
    const data = await getPublicClinicWebsite(slug);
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
    return toErrorResponse(err);
  }
}
