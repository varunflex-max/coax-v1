import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validation/common";
import {
  updateClinicWebsiteConfig,
  upsertClinicTreatment,
} from "@/modules/website/service";
import { requireClinicPermission } from "@/server/authorization/rbac";
import { AppError, toErrorResponse } from "@/server/errors/app-error";
import { assertSameOrigin } from "@/server/http/request";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ clinicId: string }> },
) {
  try {
    const { clinicId } = await context.params;
    uuidSchema.parse(clinicId);
    await requireClinicPermission(clinicId, "website:manage");
    const supabase = await createSupabaseServerClient();

    const [
      { data: config, error: configError },
      { data: treatments, error: treatmentsError },
    ] = await Promise.all([
      supabase
        .from("clinic_website_configs")
        .select(
          "id, clinic_id, hero_title, hero_subtitle, about_text, logo_url, hero_image_url, primary_color, font_family, opening_hours, is_published",
        )
        .eq("clinic_id", clinicId)
        .maybeSingle(),
      supabase
        .from("treatments")
        .select(
          "id, clinic_id, name, description, duration_minutes, is_instant_bookable, display_price_usd, is_active",
        )
        .eq("clinic_id", clinicId)
        .order("name")
        .limit(200),
    ]);

    if (configError || treatmentsError) {
      throw new AppError("INTERNAL_ERROR", "Unable to load clinic website configuration.");
    }

    return NextResponse.json({
      ok: true,
      data: {
        config,
        treatments: treatments ?? [],
      },
    });
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/clinics/[clinicId]/website",
      method: "GET",
    });
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ clinicId: string }> },
) {
  try {
    assertSameOrigin(request);
    const { clinicId } = await context.params;
    uuidSchema.parse(clinicId);
    const body = await request.json();
    const updated = await updateClinicWebsiteConfig(clinicId, body);
    return NextResponse.json({ ok: true, data: updated });
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/clinics/[clinicId]/website",
      method: "PATCH",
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
    const treatment = await upsertClinicTreatment(clinicId, body);
    return NextResponse.json({ ok: true, data: treatment }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/clinics/[clinicId]/website",
      method: "POST",
    });
  }
}
