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
    ]);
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
