import { NextRequest, NextResponse } from "next/server";
import { uuidSchema } from "@/lib/validation/common";
import {
  createManualClinicalVisit,
  listPatientClinicalVisits,
} from "@/modules/clinical-records/service";
import { toErrorResponse } from "@/server/errors/app-error";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ clinicId: string }> },
) {
  try {
    const { clinicId } = await context.params;
    uuidSchema.parse(clinicId);
    const patientId = uuidSchema.parse(
      request.nextUrl.searchParams.get("patientId"),
    );
    const visits = await listPatientClinicalVisits(clinicId, patientId);
    return NextResponse.json({ ok: true, data: visits });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ clinicId: string }> },
) {
  try {
    const { clinicId } = await context.params;
    uuidSchema.parse(clinicId);
    const body = await request.json();
    const visit = await createManualClinicalVisit(clinicId, body);
    return NextResponse.json({ ok: true, data: visit }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
