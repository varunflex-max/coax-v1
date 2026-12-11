import { NextRequest, NextResponse } from "next/server";
import { uuidSchema } from "@/lib/validation/common";
import {
  createManualClinicalVisit,
  listPatientClinicalVisits,
  updateManualClinicalVisit,
} from "@/modules/clinical-records/service";
import { OptimisticConflictError } from "@/modules/patients/service";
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

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ clinicId: string }> },
) {
  try {
    const { clinicId } = await context.params;
    uuidSchema.parse(clinicId);
    const body = await request.json();
    const visit = await updateManualClinicalVisit(clinicId, body);
    return NextResponse.json({ ok: true, data: visit });
  } catch (err) {
    if (err instanceof OptimisticConflictError) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "CONFLICT",
            message: err.message,
            serverUpdatedAt: err.serverUpdatedAt,
            serverRecord: err.serverRecord,
          },
        },
        { status: 409 },
      );
    }
    return toErrorResponse(err);
  }
}
