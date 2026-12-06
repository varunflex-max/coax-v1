import { NextRequest, NextResponse } from "next/server";
import { uuidSchema } from "@/lib/validation/common";
import { createClinicPatient, listClinicPatients } from "@/modules/patients/service";
import { toErrorResponse } from "@/server/errors/app-error";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ clinicId: string }> },
) {
  try {
    const { clinicId } = await context.params;
    uuidSchema.parse(clinicId);
    const search = request.nextUrl.searchParams.get("q") ?? undefined;
    const patients = await listClinicPatients(clinicId, search);
    return NextResponse.json({ ok: true, data: patients });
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
    const patient = await createClinicPatient(clinicId, body);
    return NextResponse.json({ ok: true, data: patient }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
