import { NextRequest, NextResponse } from "next/server";
import { uuidSchema } from "@/lib/validation/common";
import { updateClinicAppointmentStatus } from "@/modules/appointments/service";
import { toErrorResponse } from "@/server/errors/app-error";
import { assertSameOrigin } from "@/server/http/request";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ clinicId: string; appointmentId: string }> },
) {
  try {
    assertSameOrigin(request);
    const { clinicId, appointmentId } = await context.params;
    uuidSchema.parse(clinicId);
    uuidSchema.parse(appointmentId);
    const body = await request.json();
    const updated = await updateClinicAppointmentStatus(
      clinicId,
      appointmentId,
      body,
    );
    return NextResponse.json({ ok: true, data: updated });
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/clinics/[clinicId]/appointments/[appointmentId]",
      method: "PATCH",
    });
  }
}
