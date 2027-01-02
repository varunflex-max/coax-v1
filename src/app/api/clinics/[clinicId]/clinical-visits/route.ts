import { NextRequest, NextResponse } from "next/server";
import { parsePaginationParams } from "@/lib/pagination";
import { uuidSchema } from "@/lib/validation/common";
import {
  createManualClinicalVisit,
  listPatientClinicalVisits,
  updateManualClinicalVisit,
} from "@/modules/clinical-records/service";
import { requireAuthenticatedUser } from "@/server/auth/session";
import { toErrorResponse } from "@/server/errors/app-error";
import { assertSameOrigin } from "@/server/http/request";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ clinicId: string }> },
) {
  try {
    await requireAuthenticatedUser();
    const { clinicId } = await context.params;
    uuidSchema.parse(clinicId);
    const patientId = uuidSchema.parse(
      request.nextUrl.searchParams.get("patientId"),
    );
    const { limit, offset } = parsePaginationParams(request.nextUrl.searchParams);

    const result = await listPatientClinicalVisits(clinicId, patientId, { limit, offset });
    return NextResponse.json({ ok: true, data: result });
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/clinics/[clinicId]/clinical-visits",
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
    await requireAuthenticatedUser();
    const { clinicId } = await context.params;
    uuidSchema.parse(clinicId);
    const body = await request.json();
    const visit = await createManualClinicalVisit(clinicId, body);
    return NextResponse.json({ ok: true, data: visit }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/clinics/[clinicId]/clinical-visits",
      method: "POST",
    });
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ clinicId: string }> },
) {
  try {
    assertSameOrigin(request);
    await requireAuthenticatedUser();
    const { clinicId } = await context.params;
    uuidSchema.parse(clinicId);
    const body = await request.json();
    const visit = await updateManualClinicalVisit(clinicId, body);
    return NextResponse.json({ ok: true, data: visit });
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/clinics/[clinicId]/clinical-visits",
      method: "PATCH",
    });
  }
}