import { NextRequest, NextResponse } from "next/server";
import { uuidSchema } from "@/lib/validation/common";
import { updateClinicPatient, getClinicPatientWithAppointments } from "@/modules/patients/service";
import { toErrorResponse } from "@/server/errors/app-error";
import { assertSameOrigin } from "@/server/http/request";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ clinicId: string; patientId: string }> },
) {
  try {
    const { clinicId, patientId } = await context.params;
    uuidSchema.parse(clinicId);
    uuidSchema.parse(patientId);
    const result = await getClinicPatientWithAppointments(clinicId, patientId);
    return NextResponse.json({ ok: true, data: result });
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/clinics/[clinicId]/patients/[patientId]",
      method: "GET",
    });
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ clinicId: string; patientId: string }> },
) {
  try {
    assertSameOrigin(request);
    const { clinicId, patientId } = await context.params;
    uuidSchema.parse(clinicId);
    uuidSchema.parse(patientId);
    const body = await request.json();
    const patient = await updateClinicPatient(clinicId, patientId, body);
    return NextResponse.json({ ok: true, data: patient });
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/clinics/[clinicId]/patients/[patientId]",
      method: "PATCH",
    });
  }
}