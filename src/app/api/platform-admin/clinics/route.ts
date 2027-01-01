import { NextRequest, NextResponse } from "next/server";
import {
  listPlatformClinics,
  setClinicSuspensionStatus,
} from "@/modules/platform-admin/service";
import { toErrorResponse } from "@/server/errors/app-error";
import { assertSameOrigin } from "@/server/http/request";

export async function GET() {
  try {
    const clinics = await listPlatformClinics();
    return NextResponse.json(
      { ok: true, data: clinics },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/platform-admin/clinics",
      method: "GET",
    });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const body = await request.json();
    const updated = await setClinicSuspensionStatus(body);
    return NextResponse.json(
      { ok: true, data: updated },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/platform-admin/clinics",
      method: "PATCH",
    });
  }
}
