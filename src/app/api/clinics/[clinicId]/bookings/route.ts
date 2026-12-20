import { NextRequest, NextResponse } from "next/server";
import { uuidSchema } from "@/lib/validation/common";
import { createPublicClinicBooking } from "@/modules/appointments/service";
import { toErrorResponse } from "@/server/errors/app-error";
import { assertSameOrigin, getClientIp } from "@/server/http/request";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ clinicId: string }> },
) {
  try {
    assertSameOrigin(request);
    const { clinicId } = await context.params;
    uuidSchema.parse(clinicId);
    const body = await request.json();
    const ip = getClientIp(request);
    const appointment = await createPublicClinicBooking(clinicId, body, ip);
    return NextResponse.json({ ok: true, data: appointment }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/clinics/[clinicId]/bookings",
      method: "POST",
    });
  }
}
