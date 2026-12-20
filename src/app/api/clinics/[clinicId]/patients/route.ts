import { NextRequest, NextResponse } from "next/server";
import { parsePaginationParams } from "@/lib/pagination";
import { uuidSchema } from "@/lib/validation/common";
import { createClinicPatient, listClinicPatients } from "@/modules/patients/service";
import { toErrorResponse } from "@/server/errors/app-error";
import { assertSameOrigin } from "@/server/http/request";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ clinicId: string }> },
) {
  try {
    const { clinicId } = await context.params;
    uuidSchema.parse(clinicId);
    const search = request.nextUrl.searchParams.get("q") ?? undefined;
    const { limit, offset } = parsePaginationParams(request.nextUrl.searchParams);
    const result = await listClinicPatients(clinicId, search, { limit, offset });
    return NextResponse.json({ ok: true, data: result });
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/clinics/[clinicId]/patients",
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
    const { clinicId } = await context.params;
    uuidSchema.parse(clinicId);
    const body = await request.json();
    const patient = await createClinicPatient(clinicId, body);
    return NextResponse.json({ ok: true, data: patient }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/clinics/[clinicId]/patients",
      method: "POST",
    });
  }
}