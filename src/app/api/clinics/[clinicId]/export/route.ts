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

    if (clinicErr) {
      throw new AppError("INTERNAL_ERROR", "Unable to load clinic.");
    }

    // Type assertion for test environment where mock client returns never
    const clinicData = clinic as { owner_user_id: string; subscription_id: string; id: string; name: string; slug: string; timezone: string; status: string } | null;

    if (!clinicData) {
      throw new AppError("NOT_FOUND", "Clinic not found.");
    }

    if (clinicData.owner_user_id !== user.id) {
      throw new AppError(
        "FORBIDDEN",
        "Only the Clinic Owner may export clinic data.",
      );
    }

    const { data: sub, error: subErr } = await supabase
      .from("subscriptions")
      .select("plan_type, status, trial_ends_at, current_period_end, updated_at")
      .eq("id", clinicData.subscription_id)
      .maybeSingle();

    if (subErr) {
      throw new AppError(
        "INTERNAL_ERROR",
        "Unable to verify clinic subscription status.",
      );
    }

    // Type assertion for test environment where mock client returns never
    const subData = sub as { status: string; plan_type: string; trial_ends_at: string | null; current_period_end: string | null; updated_at: string | null } | null;

    if (
      !subData ||
      !isWithinThirtyDayExportWindow({
        status: subData.status,
        planType: subData.plan_type as PlanType,
        trialEndsAt: subData.trial_ends_at ?? null,
        currentPeriodEnd: subData.current_period_end ?? null,
        updatedAt: subData.updated_at ?? null,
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
      { data: patients, count: patientCount, error: patientsErr },
      { data: appointments, count: appointmentCount, error: appointmentsErr },
      { data: clinicalVisits, count: clinicalVisitCount, error: visitsErr },
      { data: treatments, count: treatmentCount, error: treatmentsErr },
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

    if (patientsErr || appointmentsErr || visitsErr || treatmentsErr) {
      throw new AppError(
        "INTERNAL_ERROR",
        "Unable to generate complete clinic export. Please try again.",
      );
    }

    await recordClinicAuditEvent({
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
        id: clinicData.id,
        name: clinicData.name,
        slug: clinicData.slug,
        timezone: clinicData.timezone,
        status: clinicData.status,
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
        "Content-Disposition": `attachment; filename="coax-export-${clinicData.slug}.json"`,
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
