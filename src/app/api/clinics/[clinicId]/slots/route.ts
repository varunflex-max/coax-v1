import { NextRequest, NextResponse } from "next/server";
import { uuidSchema } from "@/lib/validation/common";
import { getClinicAvailableSlots } from "@/modules/scheduling/service";
import { toErrorResponse } from "@/server/errors/app-error";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ clinicId: string }> },
) {
  try {
    const { clinicId } = await context.params;
    uuidSchema.parse(clinicId);

    const data = await getClinicAvailableSlots(clinicId, {
      date: request.nextUrl.searchParams.get("date") ?? undefined,
      treatmentId: request.nextUrl.searchParams.get("treatmentId") ?? undefined,
      dentistMembershipId:
        request.nextUrl.searchParams.get("dentistMembershipId") ?? undefined,
    });

    return NextResponse.json({ ok: true, data });
  } catch (err) {
    return toErrorResponse(err);
  }
}
