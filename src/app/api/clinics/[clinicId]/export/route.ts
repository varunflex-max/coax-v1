import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validation/common";
import {
  isWithinThirtyDayExportWindow,
  type PlanType,
} from "@/modules/subscriptions/service";
import { requireAuthenticatedUser } from "@/server/auth/session";
import { requireSensitiveStepUp } from "@/server/auth/step-up";
import { AppError, toErrorResponse } from "@/server/errors/app-error";
import { recordClinicAuditEvent } from "@/server/logging/audit";

/**
 * Owner-only clinic data export endpoint.
 * Enforces clinic ownership and the 30-day post-expiry/cancellation export window.
 */
export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ clinicId: string }> },
) {
  try {
    const { clinicId } = await context.params;
    uuidSchema.parse(clinicId);
    const user = await requireAuthenticatedUser();
    const supabase = await createSupabaseServerClient();

    const { data: clinic, error: clinicErr } = await supabase
      .from("clinics")
      .select("id, name, slug, timezone, status, owner_user_id, subscription_id")
      .eq("id", clinicId)
      .is("deleted_at", null)
      .maybeSingle();

    if (clinicErr || !clinic) {
      throw new AppError("NOT_FOUND", "Clinic not found.");
    }

    if (clinic.owner_user_id !== user.id) {
      throw new AppError(
        "FORBIDDEN",
        "Only the Clinic Owner may export clinic data.",
      );
    }

    const { data: sub } = await supabase
      .from("subscriptions")
      .select("plan_type, status, trial_ends_at, current_period_end, updated_at")
      .eq("id", clinic.subscription_id)
      .maybeSingle();

    if (
      !sub ||
      !isWithinThirtyDayExportWindow({
        status: sub.status as string,
        planType: sub.plan_type as PlanType,
        trialEndsAt: (sub.trial_ends_at as string | null) ?? null,
        currentPeriodEnd: (sub.current_period_end as string | null) ?? null,
        updatedAt: (sub.updated_at as string | null) ?? null,
      })
    ) {
      throw new AppError(
        "FORBIDDEN",
        "The 30-day post-expiry data export period has ended.",
      );
    }

    // Bulk clinical/patient export is a high-impact action: require fresh
    // password step-up or an AAL2 MFA session.
    await requireSensitiveStepUp(user);

    const [
      { data: patients, count: patientCount },
      { data: appointments, count: appointmentCount },
      { data: clinicalVisits, count: clinicalVisitCount },
      { data: treatments, count: treatmentCount },
    ] = await Promise.all([
      supabase
        .from("patients")
        .select(
          "id, full_name, email, phone, date_of_birth, address, emergency_contact, medical_conditions, allergies, created_at",
          { count: "exact" },
        )
        .eq("clinic_id", clinicId)
        .is("deleted_at", null)
        .limit(5000),
      supabase
        .from("appointments")
        .select(
          "id, patient_id, treatment_id, dentist_membership_id, booking_type, starts_at, ends_at, status, patient_notes, created_at",
          { count: "exact" },
        )
        .eq("clinic_id", clinicId)
        .limit(10000),
      supabase
        .from("clinical_visits")
        .select(
          "id, appointment_id, patient_id, dentist_membership_id, visit_at, treatments_performed, medical_conditions_snapshot, allergies_snapshot, soap_subjective, soap_objective, soap_assessment, soap_plan",
          { count: "exact" },
        )
        .eq("clinic_id", clinicId)
        .limit(10000),
      supabase
        .from("treatments")
        .select(
          "id, name, description, duration_minutes, is_instant_bookable, display_price_usd, is_active",
          { count: "exact" },
        )
        .eq("clinic_id", clinicId)
        .limit(500),
    ]);

    await recordClinicAuditEvent(supabase, {
      clinicId,
      actorUserId: user.id,
      action: "clinic.data_exported",
      entityType: "clinic",
      entityId: clinicId,
      summary: "Owner exported clinic data package",
    });

    const payload = {
      exportedAt: new Date().toISOString(),
      clinic: {
        id: clinic.id,
        name: clinic.name,
        slug: clinic.slug,
        timezone: clinic.timezone,
        status: clinic.status,
      },
      patients: patients ?? [],
      treatments: treatments ?? [],
      appointments: appointments ?? [],
      clinicalVisits: clinicalVisits ?? [],
      // Row caps above protect the worker from unbounded exports; surface
      // truncation explicitly instead of silently handing over a partial
      // package that looks complete.
      truncated: {
        patients: (patientCount ?? 0) > 5000,
        appointments: (appointmentCount ?? 0) > 10000,
        clinicalVisits: (clinicalVisitCount ?? 0) > 10000,
        treatments: (treatmentCount ?? 0) > 500,
      },
      totals: {
        patients: patientCount ?? 0,
        appointments: appointmentCount ?? 0,
        clinicalVisits: clinicalVisitCount ?? 0,
        treatments: treatmentCount ?? 0,
      },
    };

    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="coax-export-${clinic.slug}.json"`,
        "Cache-Control": "no-store, no-cache, must-revalidate, private",
      },
    });
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/clinics/[clinicId]/export",
      method: "GET",
    });
  }
}
