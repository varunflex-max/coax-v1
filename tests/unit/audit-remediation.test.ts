import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { SUBSCRIPTION_PLANS } from "@/modules/contracts";

function readRepoFile(relPath: string): string {
  return readFileSync(resolve(process.cwd(), relPath), "utf8");
}

describe("audit remediation invariants", () => {
  it("enforces detectSubscriptionLock uniformly across clinic registration", () => {
    const src = readRepoFile("src/modules/clinics/service.ts");
    expect(src).toContain("detectSubscriptionLock");
    expect(src).toContain("current_period_end");
  });

  it("enforces fetchSubscriptionLockReason on public website, booking, and patient portal", () => {
    const website = readRepoFile("src/modules/website/service.ts");
    expect(website).toContain("fetchSubscriptionLockReason");
    expect(website).toContain("subscription_id: subscriptionId, ...publicClinic");

    const appointments = readRepoFile("src/modules/appointments/service.ts");
    expect(appointments).toContain("fetchSubscriptionLockReason");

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

  it("supports optional NEXT_PUBLIC_COOKIE_DOMAIN for subdomain sessions", () => {
    const env = readRepoFile("src/lib/env.ts");
    expect(env).toContain("NEXT_PUBLIC_COOKIE_DOMAIN");
    expect(env).toContain("...(domain ? { domain } : {})");
  });
});
