import { NextRequest, NextResponse } from "next/server";
import { unwrapRelation } from "@/lib/supabase/relations";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "@/lib/supabase/server";
import { listUserClinics, registerOwnerClinic } from "@/modules/clinics/service";
import { ensureTermsAccepted } from "@/modules/legal/service";
import {
  cancelSubscriptionAtPeriodEnd,
  clearPendingUpgrade,
  createMidCycleUpgradeCheckout,
  createSubscriptionCheckout,
  listOwnerPayments,
  startSevenDayTrial,
  verifyAndActivateSubscriptionPayment,
} from "@/modules/subscriptions/service";
import { detectSubscriptionLock } from "@/modules/subscriptions/status";
import { getOptionalUser, requireVerifiedUser } from "@/server/auth/session";
import { AppError, toErrorResponse } from "@/server/errors/app-error";
import {
  assertSameOrigin,
  getClientIp,
  hashIpForAudit,
} from "@/server/http/request";
import { checkRateLimit } from "@/server/rate-limit/limiter";

export async function GET() {
  try {
    const user = await getOptionalUser();
    if (!user) {
      return NextResponse.json({
        ok: true,
        data: { authenticated: false, user: null, subscription: null, clinics: [], payments: [] },
      });
    }

    const supabase = await createSupabaseServerClient();
    const [
      { data: subscription, error: subError },
      memberships,
      payments,
    ] = await Promise.all([
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (supabase as any)
        .from("subscriptions")
        .select("id, plan_type, clinic_limit, pending_clinic_limit, status, trial_ends_at, current_period_end, cancel_at_period_end")
        .eq("owner_user_id", user.id)
        .maybeSingle(),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      listUserClinics() as Promise<Array<{ clinics: { id: string; name: string; slug: string; timezone: string; status: string } | null; roles: string[] } | any>>,
      listOwnerPayments(user.id),
    ]);

    if (subError) {
      throw new AppError("INTERNAL_ERROR", "Unable to load subscription.");
    }

    // Compute effective subscription lock status for UI
    const lockReason = subscription
      ? detectSubscriptionLock({
          status: subscription.status,
          planType: subscription.plan_type,
          trialEndsAt: subscription.trial_ends_at,
          currentPeriodEnd: subscription.current_period_end,
          cancelAtPeriodEnd: subscription.cancel_at_period_end,
        })
      : null;

    const clinics = memberships.map((m) => {
      const c = unwrapRelation(m.clinics);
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
        subscription: subscription
          ? { ...subscription, lockReason }
          : null,
        clinics,
        payments,
      },
    });
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/onboarding/owner",
      method: "GET",
    });
  }
}

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const ip = getClientIp(request);
    await checkRateLimit(`owner-onboarding:ip:${ip}`, 30, 60_000);

    // Owner billing/clinic actions require a confirmed email address.
    const user = await requireVerifiedUser();
    await checkRateLimit(`owner-onboarding:user:${user.id}`, 20, 60_000);

    let body: Record<string, unknown>;
    try {
      body = await request.json();
    } catch {
      throw new AppError("VALIDATION_ERROR", "Malformed JSON request body.");
    }
    const action =
      typeof body?.action === "string" ? body.action : "register_clinic";

    if (action === "clear_pending_upgrade") {
      const sub = await clearPendingUpgrade();
      return NextResponse.json({ ok: true, data: sub }, { status: 200 });
    }
    if (action === "cancel_subscription") {
      const sub = await cancelSubscriptionAtPeriodEnd();
      return NextResponse.json({ ok: true, data: sub }, { status: 200 });
    }
    const context =
      action === "create_checkout" ||
      action === "upgrade_tier" ||
      action === "verify_payment"
        ? "checkout"
        : "onboarding";

    const admin = createSupabaseAdminClient();
    await ensureTermsAccepted({
      supabase: admin,
      userId: user.id,
      acceptedNow: body?.acceptTerms === true,
      context,
      ipHash: hashIpForAudit(ip),
    });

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
    return toErrorResponse(err, {
      endpoint: "/api/onboarding/owner",
      method: "POST",
    });
  }
}
