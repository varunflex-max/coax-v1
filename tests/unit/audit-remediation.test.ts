import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { SUBSCRIPTION_PLANS } from "@/modules/contracts";
import { CLINIC_ROLES, hasClinicPermission } from "@/lib/auth/roles";

function readRepoFile(relPath: string): string {
  return readFileSync(resolve(process.cwd(), relPath), "utf8");
}

describe("audit remediation invariants", () => {
  it("enforces subscription lock via atomic RPC in clinic registration", () => {
    const src = readRepoFile("src/modules/clinics/service.ts");
    // RPC handles subscription lock internally; verify RPC is called
    expect(src).toContain("create_clinic_with_defaults");
    expect(src).toContain("admin.rpc");
  });

  it("enforces subscription lock via atomic RPC on public website, booking, and patient portal", () => {
    const website = readRepoFile("src/modules/website/service.ts");
    expect(website).toContain("fetchSubscriptionLockReason");
    expect(website).toContain("subscription_id: subscriptionId, ...publicClinic");

    const appointments = readRepoFile("src/modules/appointments/service.ts");
    // book_appointment RPC handles subscription lock internally
    expect(appointments).toContain("book_appointment");
    expect(appointments).toContain("admin.rpc");

    const portal = readRepoFile("src/app/api/clinics/[clinicId]/portal/route.ts");
    expect(portal).toContain("fetchSubscriptionLockReason");
  });

  it("supports clearing abandoned pending clinic tier upgrades", () => {
    const subs = readRepoFile("src/modules/subscriptions/service.ts");
    expect(subs).toContain("export async function clearPendingUpgrade()");

    const ownerRoute = readRepoFile("src/app/api/onboarding/owner/route.ts");
    expect(ownerRoute).toContain('action === "clear_pending_upgrade"');
    expect(ownerRoute).toContain("pending_clinic_limit");
    expect(ownerRoute).toContain("current_period_end");

    const subUi = readRepoFile("src/components/billing/SubscriptionOptions.tsx");
    expect(subUi).toContain("Cancel pending upgrade");
    expect(subUi).toContain("current_period_end");
  });

  it("tracks expired and locked subscription statuses in platform metrics", () => {
    const metrics = readRepoFile("src/app/api/platform-admin/metrics/route.ts");
    expect(metrics).toContain('row.status === "expired"');
    expect(metrics).toContain('row.status === "locked"');
  });

  it("accurately labels six_month plan as manual renewal", () => {
    const sixMonth = SUBSCRIPTION_PLANS.find((p) => p.id === "six_month");
    expect(sixMonth).toBeDefined();
    expect(sixMonth?.durationLabel).not.toMatch(/auto-renew/i);
    expect(sixMonth?.durationLabel).toMatch(/manual renewal/i);
  });

  it("gates SOAP visit editing to owner, manager, and dentist and returns updated_at", () => {
    const clinicalService = readRepoFile("src/modules/clinical-records/service.ts");
    expect(clinicalService).toContain("created_at, updated_at");

    const patientPage = readRepoFile(
      "src/app/site/[slug]/admin/patients/[id]/page.tsx",
    );
    expect(patientPage).toContain("canEditClinicalVisits");
    expect(patientPage).toContain('method: "PATCH"');
    expect(patientPage).toContain("baseUpdatedAt");
  });

  it("uses DB-backed draft_id idempotency instead of per-isolate Map caching", () => {
    const migration = readRepoFile(
      "supabase/migrations/0012_clinical_visit_draft_id.sql",
    );
    expect(migration).toContain("idx_clinical_visits_clinic_draft_id");

    const clinicalService = readRepoFile("src/modules/clinical-records/service.ts");
    expect(clinicalService).not.toContain("appliedClinicalDrafts");
    expect(clinicalService).toContain("draft_id: parsed.draftId ?? null");
  });

  it("beacons anonymized Web Vitals to /api/telemetry/vitals", () => {
    const route = readRepoFile("src/app/api/telemetry/vitals/route.ts");
    expect(route).toContain("assertSameOrigin");
    expect(route).toContain("checkRateLimit");
    expect(route).toContain("web_vital");

    const reporter = readRepoFile("src/components/shell/WebVitalsReporter.tsx");
    expect(reporter).toContain("/api/telemetry/vitals");
    expect(reporter).toContain("sendBeacon");
  });

  it("keeps owner export/list/count flows on the user-scoped client so the 0017 RLS owner exception applies", () => {
    const exportRoute = readRepoFile(
      "src/app/api/clinics/[clinicId]/export/route.ts",
    );
    // Owner export reads clinics and clinical rows through the authenticated
    // (RLS-enforced) client, verifies ownership, and keeps step-up + window.
    expect(exportRoute).toContain("createSupabaseServerClient");
    expect(exportRoute).not.toContain("createSupabaseAdminClient");
    expect(exportRoute).toContain("clinicData.owner_user_id !== user.id");
    expect(exportRoute).toContain("isWithinThirtyDayExportWindow");
    expect(exportRoute).toContain("await requireSensitiveStepUp(user)");

    const clinicService = readRepoFile("src/modules/clinics/service.ts").replace(
      /\r\n/g,
      "\n",
    );
    // listUserClinics uses user-scoped client
    expect(clinicService).toContain("export async function listUserClinics()");
    expect(clinicService).toContain(
      'from("clinic_memberships")\n    .select("roles, clinics!inner(id, name, slug, timezone, status)")\n    .eq("user_id", user.id)\n    .eq("status", "active")',
    );
    // registerOwnerClinic now uses atomic RPC instead of direct DB writes
    expect(clinicService).toContain("create_clinic_with_defaults");
    expect(clinicService).toContain("admin.rpc");

    // Page context resolves the locked screen from the user-scoped clinic read.
    const pageContext = readRepoFile("src/server/authorization/page-context.ts");
    expect(pageContext).toContain("createSupabaseServerClient");
    expect(pageContext).toContain('if (clinicSummary.status !== "active")');
    expect(pageContext).toContain('status: "locked"');

    // RBAC guard still reads the clinic through the user-scoped client and
    // enforces clinic status server-side (owner does not bypass 423s).
    const rbac = readRepoFile("src/server/authorization/rbac.ts");
    expect(rbac).toContain("createSupabaseServerClient");
    expect(rbac).toContain('if (params.clinicStatus !== "active")');
    // effectiveStatus variable is assigned "locked" when subscription lock detected
    expect(rbac).toContain('effectiveStatus = "locked"');
  });

  it("aligns patient-documents storage read roles with clinical_notes:read", () => {
    const sql = readRepoFile(
      "supabase/migrations/0019_harden_patient_document_storage_policies.sql",
    );
    const start = sql.indexOf(
      'CREATE POLICY "Clinic staff read patient documents"',
    );
    const next = sql.indexOf("CREATE POLICY", start + 1);
    const readPolicy = sql.slice(start, next === -1 ? undefined : next);
    const match = readPolicy.match(/ARRAY\[([^\]]+)\]::public\.clinic_role\[\]/);
    expect(match).not.toBeNull();
    const storageReadRoles = (match?.[1] ?? "")
      .split(",")
      .map((role) => role.trim().replace(/^'|'$/g, ""))
      .sort();

    // Receptionist lacks clinical_notes:read, so it must never read clinical docs.
    expect(hasClinicPermission(["receptionist"], "clinical_notes:read")).toBe(
      false,
    );
    const clinicalReadRoles = CLINIC_ROLES.filter((role) =>
      hasClinicPermission([role], "clinical_notes:read"),
    ).sort();
    expect(storageReadRoles).toEqual(clinicalReadRoles);
    expect(storageReadRoles).not.toContain("receptionist");
  });

  it("supports optional NEXT_PUBLIC_COOKIE_DOMAIN for subdomain sessions", () => {
    const env = readRepoFile("src/lib/env.ts");
    expect(env).toContain("NEXT_PUBLIC_COOKIE_DOMAIN");
    expect(env).toContain("...(domain ? { domain } : {})");
  });
});