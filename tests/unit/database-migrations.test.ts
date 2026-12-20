import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const MIGRATIONS_DIR = path.resolve(process.cwd(), "supabase/migrations");

function readMigration(filename: string): string {
  return fs.readFileSync(path.join(MIGRATIONS_DIR, filename), "utf8");
}

describe("Stage 8 database migrations & RLS security", () => {
  it("contains ordered SQL migration files", () => {
    const sqlFiles = fs
      .readdirSync(MIGRATIONS_DIR)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    expect(sqlFiles).toEqual([
      "0001_extensions_and_types.sql",
      "0002_core_tables_and_indexes.sql",
      "0003_rls_and_security.sql",
      "0004_rls_and_security_hardening.sql",
      "0005_stage12_security_and_performance.sql",
      "0006_security_and_rpc_hardening.sql",
      "0007_webhook_events_ttl_cleanup.sql",
      "0008_storage_buckets_and_policies.sql",
      "0009_profiles_co_member_read.sql",
      "0010_security_hardening_and_verification_layers.sql",
      "0011_audit_security_improvements.sql",
      "0012_clinical_visit_draft_id.sql",
      "0013_payments_and_cancellation.sql",
    ]);
  });

  it("hardens profile privilege escalation, clinic column reads, and account deletion in 0011", () => {
    const sql = readMigration("0011_audit_security_improvements.sql");

    // SEC-001: prevent self-escalation to platform admin
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.guard_profile_sensitive_columns()");
    expect(sql).toContain("NEW.is_platform_admin IS DISTINCT FROM OLD.is_platform_admin");
    expect(sql).toContain("REVOKE UPDATE (is_platform_admin) ON public.profiles FROM anon, authenticated;");

    // SEC-002: restrict anon clinic reads to public columns only + owner read
    expect(sql).toContain("FOR SELECT TO anon");
    expect(sql).toContain("REVOKE SELECT ON public.clinics FROM anon;");
    expect(sql).toContain("CREATE POLICY clinics_owner_read ON public.clinics");

    // SEC-006: allow FK cascade/set-null on profile deletion while staying append-only
    expect(sql).toContain("ON DELETE SET NULL");
    expect(sql).toContain("pg_trigger_depth() > 1");
    expect(sql).toContain("verification_applicant_notes");
  });

  it("hardens SECURITY DEFINER RPCs, consent/verification tables, and RLS in 0010", () => {
    const sql = readMigration(
      "0010_security_hardening_and_verification_layers.sql",
    );

    // Rate limiter RPC must not be executable by API roles.
    expect(sql).toContain(
      "REVOKE ALL ON FUNCTION public.check_rate_limit(TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;",
    );
    expect(sql).toContain(
      "GRANT EXECUTE ON FUNCTION public.check_rate_limit(TEXT, INTEGER, INTEGER) TO service_role;",
    );
    expect(sql).toContain("LEAST(GREATEST(COALESCE(p_max_requests, 10), 1), 100000)");
    expect(sql).toContain("SET search_path = public, pg_temp");

    // New compliance/verification tables exist and have RLS enabled.
    for (const table of [
      "legal_documents",
      "legal_acceptances",
      "account_security_events",
    ]) {
      expect(sql).toContain(
        `ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`,
      );
    }
    expect(sql).toContain("prevent_append_only_mutation");
    expect(sql).toContain("REVOKE UPDATE, DELETE ON public.legal_acceptances FROM anon, authenticated;");
    expect(sql).toContain("verification_status IN ('unverified', 'pending', 'verified', 'rejected')");
    expect(sql).toContain("Only the Platform Administrator may record a clinic verification decision.");
  });

  it("grants co-members read access to shared-clinic profiles (staff roster fix)", () => {
    const coMemberSql = readMigration("0009_profiles_co_member_read.sql");

    // The policy must be row-scoped to shared ACTIVE clinic memberships so
    // tenant isolation is preserved.
    expect(coMemberSql).toContain(
      "CREATE POLICY profiles_clinic_member_read ON public.profiles",
    );
    expect(coMemberSql).toContain("own.status = 'active'");
    expect(coMemberSql).toContain("other.status = 'active'");
    expect(coMemberSql).toContain("other.clinic_id = own.clinic_id");
  });

  it("enforces core schema invariants, SOAP columns, and double-booking exclusion", () => {
    const schemaSql = readMigration("0002_core_tables_and_indexes.sql");

    expect(schemaSql).toContain("CHECK (clinic_limit BETWEEN 1 AND 5)");
    expect(schemaSql).toContain("CHECK (currency = 'USD')");
    expect(schemaSql).toContain("CHECK (bound_role <> 'owner')");
    expect(schemaSql).toContain("EXCLUDE USING gist");
    expect(schemaSql).toContain("soap_subjective TEXT NOT NULL");
    expect(schemaSql).toContain("soap_objective TEXT NOT NULL");
    expect(schemaSql).toContain("soap_assessment TEXT NOT NULL");
    expect(schemaSql).toContain("soap_plan TEXT NOT NULL");
  });

  it("enables RLS on all 15 tables and hardens SECURITY DEFINER functions", () => {
    const rlsSql = readMigration("0003_rls_and_security.sql");

    const expectedTables = [
      "profiles",
      "subscriptions",
      "clinics",
      "clinic_memberships",
      "staff_registration_codes",
      "clinic_website_configs",
      "treatments",
      "dentist_schedules",
      "schedule_change_requests",
      "patients",
      "appointments",
      "clinical_visits",
      "clinic_activity_logs",
      "webhook_events",
      "rate_limits",
    ];

    for (const table of expectedTables) {
      expect(rlsSql).toContain(
        `ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`,
      );
    }

    expect(rlsSql).toContain("SET search_path = public");
    expect(rlsSql).toContain("CREATE OR REPLACE FUNCTION public.handle_new_user()");
    expect(rlsSql).toContain("on_auth_user_created");
    // Receptionist must not appear in clinical_visits policies
    const clinicalSection = rlsSql.slice(
      rlsSql.indexOf("12. Clinical Visits"),
      rlsSql.indexOf("13. Clinic Activity Logs"),
    );
    expect(clinicalSection).not.toContain("'receptionist'");

    // Activity logs must be append-only (no UPDATE or DELETE policies)
    const auditSection = rlsSql.slice(rlsSql.indexOf("13. Clinic Activity Logs"));
    expect(auditSection).not.toContain("FOR UPDATE");
    expect(auditSection).not.toContain("FOR DELETE");
  });
});
