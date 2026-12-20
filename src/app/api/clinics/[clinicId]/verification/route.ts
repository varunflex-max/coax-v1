import { NextRequest, NextResponse } from "next/server";
import {
  getClinicVerificationState,
  submitClinicVerification,
} from "@/modules/clinics/verification";
import { toErrorResponse } from "@/server/errors/app-error";
import { assertSameOrigin, getClientIp } from "@/server/http/request";
import { checkRateLimit } from "@/server/rate-limit/limiter";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ clinicId: string }> },
) {
  try {
    const { clinicId } = await context.params;
    const data = await getClinicVerificationState(clinicId);
    return NextResponse.json(
      { ok: true, data },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/clinics/[clinicId]/verification",
      method: "GET",
    });
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ clinicId: string }> },
) {
  try {
    assertSameOrigin(request);
    const ip = getClientIp(request);
    await checkRateLimit(`clinic-verification:ip:${ip}`, 20, 60_000);
    const { clinicId } = await context.params;
    const body = await request.json();
    const data = await submitClinicVerification(clinicId, body);
    return NextResponse.json({ ok: true, data }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/clinics/[clinicId]/verification",
      method: "POST",
    });
  }
}
