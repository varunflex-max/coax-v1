import { NextRequest, NextResponse } from "next/server";
import { buildPaginatedResponse, parsePaginationParams } from "@/lib/pagination";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validation/common";
import { requireClinicPermission } from "@/server/authorization/rbac";
import { AppError, toErrorResponse } from "@/server/errors/app-error";

interface AppointmentItem {
  id: string;
  patient_id: string;
  treatment_id: string;
  dentist_membership_id: string | null;
  booking_type: string;
  starts_at: string;
  ends_at: string;
  status: string;
  patient_notes: string | null;
  cancellation_reason: string | null;
  patients?: { full_name?: string } | { full_name?: string }[];
  treatments?: { name?: string } | { name?: string }[];
  clinic_memberships?: { id: string; profiles?: { full_name?: string } | { full_name?: string }[] } | { id: string; profiles?: { full_name?: string } | { full_name?: string }[] }[];
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ clinicId: string }> },
) {
  try {
    const { clinicId } = await context.params;
    uuidSchema.parse(clinicId);
    await requireClinicPermission(clinicId, "appointments:read");
    const supabase = await createSupabaseServerClient();

    const { limit, offset } = parsePaginationParams(request.nextUrl.searchParams);
    const status = request.nextUrl.searchParams.get("status") ?? undefined;
    const search = request.nextUrl.searchParams.get("q") ?? undefined;

    let appointmentsQuery = supabase
      .from("appointments")
      .select(
        "id, patient_id, treatment_id, dentist_membership_id, booking_type, starts_at, ends_at, status, patient_notes, cancellation_reason, patients(full_name), treatments(name), clinic_memberships(id, profiles(full_name))",
        { count: "exact" }
      )
      .eq("clinic_id", clinicId)
      .order("starts_at", { ascending: false })
      .range(offset, offset + limit - 1);

    if (status) {
      appointmentsQuery = appointmentsQuery.eq("status", status);
    }

    if (search && search.trim()) {
      const sanitized = search.trim().replace(/[,()*"]/g, "");
      if (sanitized) {
        const term = `%${sanitized}%`;
        // PostgREST does not support cross-table columns in a top-level .or()
        // filter; resolve matching patient/treatment IDs first in parallel.
        const [{ data: matchingPatients, error: patErr }, { data: matchingTreatments, error: trErr }] =
          await Promise.all([
            supabase
              .from("patients")
              .select("id")
              .eq("clinic_id", clinicId)
              .is("deleted_at", null)
              .ilike("full_name", term)
              .limit(100),
            supabase
              .from("treatments")
              .select("id")
              .eq("clinic_id", clinicId)
              .ilike("name", term)
              .limit(100),
          ]);

        if (patErr || trErr) {
          throw new AppError("INTERNAL_ERROR", "Unable to search clinic appointments.");
        }

        const clauses: string[] = [];
        const patientIds = (matchingPatients ?? []).map((p) => p.id as string);
        const treatmentIds = (matchingTreatments ?? []).map((t) => t.id as string);
        if (patientIds.length > 0) {
          clauses.push(`patient_id.in.(${patientIds.join(",")})`);
        }
        if (treatmentIds.length > 0) {
          clauses.push(`treatment_id.in.(${treatmentIds.join(",")})`);
        }

        if (clauses.length === 0) {
          const { data: dentists } = await supabase
            .from("clinic_memberships")
            .select("id, profiles!inner(full_name)")
            .eq("clinic_id", clinicId)
            .eq("status", "active")
            .contains("roles", ["dentist"]);
          return NextResponse.json({
            ok: true,
            data: {
              appointments: buildPaginatedResponse<AppointmentItem>([], {
                limit,
                offset,
                total: 0,
              }),
              dentists: dentists ?? [],
            },
          });
        }

        appointmentsQuery = appointmentsQuery.or(clauses.join(","));
      }
    }

    const [{ data: appointments, error, count }, { data: dentists }] = await Promise.all([
      appointmentsQuery,
      supabase
        .from("clinic_memberships")
        .select("id, profiles!inner(full_name)")
        .eq("clinic_id", clinicId)
        .eq("status", "active")
        .contains("roles", ["dentist"]),
    ]);

    if (error) {
      throw new AppError("INTERNAL_ERROR", "Unable to load clinic appointments.");
    }

    const total = count ?? 0;
    const response = buildPaginatedResponse<AppointmentItem>(
      (appointments ?? []) as AppointmentItem[],
      { limit, offset, total },
    );

    return NextResponse.json({
      ok: true,
      data: {
        appointments: response,
        dentists: dentists ?? [],
      },
    });
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/clinics/[clinicId]/appointments",
      method: "GET",
    });
  }
}