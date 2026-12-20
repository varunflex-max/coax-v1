import { NextRequest, NextResponse } from "next/server";
import { reviewClinicVerification } from "@/modules/platform-admin/service";
import { toErrorResponse } from "@/server/errors/app-error";
import { assertSameOrigin, getClientIp } from "@/server/http/request";
import { checkRateLimit } from "@/server/rate-limit/limiter";

/**
 * Platform Admin verification decision (approve/reject). Requires AAL2 MFA or
 * fresh password step-up; never exposes clinical data.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ clinicId: string }> },
) {
  try {
    assertSameOrigin(request);
    const ip = getClientIp(request);
    await checkRateLimit(`platform-verification:${ip}`, 30, 60_000);
    const { clinicId } = await context.params;
    const body = await request.json();
    const updated = await reviewClinicVerification(clinicId, body);
    return NextResponse.json(
      { ok: true, data: updated },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/platform-admin/clinics/[clinicId]/verification",
      method: "POST",
    });
  }
}
