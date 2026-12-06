import { NextRequest, NextResponse } from "next/server";
import {
  listPlatformClinics,
  setClinicSuspensionStatus,
} from "@/modules/platform-admin/service";
import { toErrorResponse } from "@/server/errors/app-error";

export async function GET() {
  try {
    const clinics = await listPlatformClinics();
    return NextResponse.json({ ok: true, data: clinics });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = await request.json();
    const updated = await setClinicSuspensionStatus(body);
    return NextResponse.json({ ok: true, data: updated });
  } catch (err) {
    return toErrorResponse(err);
  }
}
