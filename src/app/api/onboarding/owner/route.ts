import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { listUserClinics, registerOwnerClinic } from "@/modules/clinics/service";
import {
  createMidCycleUpgradeCheckout,
  createSubscriptionCheckout,
  startSevenDayTrial,
  verifyAndActivateSubscriptionPayment,
} from "@/modules/subscriptions/service";
import { getOptionalUser } from "@/server/auth/session";
import { toErrorResponse } from "@/server/errors/app-error";

export async function GET() {
  try {
    const user = await getOptionalUser();
    if (!user) {
      return NextResponse.json({
        ok: true,
        data: { authenticated: false, user: null, subscription: null, clinics: [] },
      });
    }

    const supabase = await createSupabaseServerClient();
    const [{ data: subscription }, memberships] = await Promise.all([
      supabase
        .from("subscriptions")
        .select("id, plan_type, clinic_limit, status, trial_ends_at")
        .eq("owner_user_id", user.id)
        .maybeSingle(),
      listUserClinics(),
    ]);

    const clinics = memberships.map((m) => {
      const c = Array.isArray(m.clinics) ? m.clinics[0] : m.clinics;
      return {
        id: c?.id ?? "",
        name: c?.name ?? "",
        slug: c?.slug ?? "",
        timezone: c?.timezone ?? "UTC",
        status: c?.status ?? "active",
      };
    });

    return NextResponse.json({
      ok: true,
      data: {
        authenticated: true,
        user,
        subscription: subscription ?? null,
        clinics,
      },
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    if (body?.action === "start_trial") {
      const subscription = await startSevenDayTrial();
      return NextResponse.json({ ok: true, data: subscription }, { status: 201 });
    }
    if (body?.action === "create_checkout") {
      const checkout = await createSubscriptionCheckout(body);
      return NextResponse.json({ ok: true, data: checkout }, { status: 201 });
    }
    if (body?.action === "upgrade_tier") {
      const upgrade = await createMidCycleUpgradeCheckout(body);
      return NextResponse.json({ ok: true, data: upgrade }, { status: 201 });
    }
    if (body?.action === "verify_payment") {
      const sub = await verifyAndActivateSubscriptionPayment(body);
      return NextResponse.json({ ok: true, data: sub }, { status: 200 });
    }

    const clinic = await registerOwnerClinic(body);
    return NextResponse.json({ ok: true, data: clinic }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
