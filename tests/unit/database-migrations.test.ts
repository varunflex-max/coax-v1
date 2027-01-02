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
      "0014_audit_log_and_retention_hardening.sql",
      "0015_audit_security_and_billing_hardening.sql",
      "0016_atomic_billing_fulfillment.sql",
      "0017_restore_locked_clinic_owner_access.sql",
      "0018_revoke_rls_auto_enable_exec.sql",
      "0019_harden_patient_document_storage_policies.sql",
      "0020_rls_mfa_entitlement_hardening.sql",
      "0021_transactional_rpcs_booking_reschedule_clinic.sql",
      "0022_razorpay_webhook_lifecycle_and_idempotency.sql",
      "0023_fix_audit_log_append_only_trigger.sql",
      "0024_audit_outbox_and_retry.sql",
      "0025_fix_rate_limits_cleanup_and_schedule.sql",
      "0026_forensic_sql_rls_and_rpc_fixes.sql",
      "0027_backend_audit_hardening.sql",
    ]);
  });

  it("revokes client EXECUTE on public.rls_auto_enable() in 0018", () => {
    const sql = readMigration("0018_revoke_rls_auto_enable_exec.sql");

    expect(sql).toContain("REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC;");
    expect(sql).toContain("REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM anon;");
    expect(sql).toContain(
      "REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM authenticated;",
    );
  });

  it("hardens patient-documents storage policies in 0019", () => {
    const sql = readMigration(
      "0019_harden_patient_document_storage_policies.sql",
    );

    // Idempotently drops and recreates the three clinic-staff policies only.
    for (const policy of [
      "Clinic staff read patient documents",
      "Clinic staff upload patient documents",
      "Clinic staff delete patient documents",
    ]) {
      expect(sql).toContain(
        `DROP POLICY IF EXISTS "${policy}" ON storage.objects;`,
      );
      expect(sql).toContain(`CREATE POLICY "${policy}"`);
    }
    expect(sql).not.toContain('CREATE POLICY "Patients upload own documents"');
    expect(sql).not.toContain("clinic-assets");

    // Extract each recreated policy body for role assertions.
    const section = (name: string) => {
      const start = sql.indexOf(`CREATE POLICY "${name}"`);
      const next = sql.indexOf("CREATE POLICY", start + 1);
      return sql.slice(start, next === -1 ? undefined : next);
    };
    const readPolicy = section("Clinic staff read patient documents");
    const uploadPolicy = section("Clinic staff upload patient documents");
    const deletePolicy = section("Clinic staff delete patient documents");

    for (const [label, body] of [
      ["read", readPolicy],
      ["upload", uploadPolicy],
      ["delete", deletePolicy],
    ] as const) {
      expect(body, `${label} policy scope`).toContain(
        "bucket_id = 'patient-documents'",
      );
      expect(body, `${label} policy path clinic id`).toContain(
        "(storage.foldername(name))[1]",
      );
      // Authorization delegates to 0017's active-membership + status/owner helper.
      expect(body, `${label} policy helper`).toContain(
        "public.auth_has_clinic_role(",
      );
      // Guarded UUID cast so malformed paths evaluate false instead of erroring.
      expect(body, `${label} policy guarded cast`).toContain(
        "WHEN (storage.foldername(name))[1] ~*",
      );
      expect(body, `${label} policy must exclude receptionist`).not.toContain(
        "'receptionist'",
      );
    }

    // Read + upload keep clinical roles; delete includes dentist.
    expect(readPolicy).toContain(
      "ARRAY['owner','manager','dentist','assistant','nurse','hygienist']",
    );
    expect(uploadPolicy).toContain(
      "ARRAY['owner','manager','dentist','assistant','nurse','hygienist']",
    );
    expect(deletePolicy).toContain("ARRAY['owner','manager','dentist']");
    expect(deletePolicy).toContain("'dentist'");
  });

  it("hardens RLS with MFA, email verification, and entitlement in 0020", () => {
    const sql = readMigration("0020_rls_mfa_entitlement_hardening.sql");

    // New helper: auth_is_aal2()
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.auth_is_aal2()");
    expect(sql).toContain("current_setting('request.jwt.claims', true)");
    expect(sql).toContain("::jsonb ->> 'aal'");
    expect(sql).toContain("COALESCE");
    expect(sql).toContain("NULLIF");
    expect(sql).toContain("RETURNS BOOLEAN");
    expect(sql).toContain("SECURITY DEFINER");
    expect(sql).toContain("SET search_path = public, pg_temp");

    // New helper: auth_email_confirmed() — strict boolean via EXISTS
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.auth_email_confirmed()");
    expect(sql).toContain("SELECT EXISTS (");
    expect(sql).toContain("SELECT 1 FROM auth.users");
    expect(sql).toContain("WHERE id = auth.uid()");
    expect(sql).toContain("AND email_confirmed_at IS NOT NULL");
    expect(sql).toContain("RETURNS BOOLEAN");
    expect(sql).toContain("SECURITY DEFINER");
    expect(sql).toContain("SET search_path = public, pg_temp");
    // Old pattern (direct column access) must be gone
    expect(sql).not.toContain("auth.users.email_confirmed_at IS NOT NULL\n  FROM auth.users\n  WHERE auth.users.id = auth.uid()");

    // Scoped helper: auth_has_clinic_role_scoped (3 args, NO DEFAULT)
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.auth_has_clinic_role_scoped(");
    expect(sql).toContain("target_clinic_id UUID");
    expect(sql).toContain("allowed_roles public.clinic_role[]");
    expect(sql).toContain("p_allow_owner_exception BOOLEAN");
    // Must NOT have DEFAULT
    expect(sql).not.toContain("p_allow_owner_exception BOOLEAN DEFAULT");
    expect(sql).toContain("RETURNS BOOLEAN");
    expect(sql).toContain("SECURITY DEFINER");
    expect(sql).toContain("SET search_path = public, pg_temp");
    // MFA enforcement
    expect(sql).toContain("auth.mfa_factors");
    expect(sql).toContain("factor_type = 'totp'");
    expect(sql).toContain("status = 'verified'");
    expect(sql).toContain("public.auth_is_aal2()");
    // Email confirmation enforcement
    expect(sql).toContain("public.auth_email_confirmed()");
    // Entitlement enforcement: clean parentheses around s.status condition
    expect(sql).toContain("s.status IN ('active', 'trialing')");
    expect(sql).toContain("s.trial_ends_at > now()");
    expect(sql).toContain("p_allow_owner_exception AND c.owner_user_id = auth.uid()");
    // Fail-closed: no s.id IS NULL OR prefix in active entitlement check
    const rollbackIdx = sql.indexOf("-- Rollback");
    const activeSql = rollbackIdx !== -1 ? sql.slice(0, rollbackIdx) : sql;
    expect(activeSql).toContain("s.status IN ('active', 'trialing')");
    expect(activeSql).toContain("s.trial_ends_at > now()");
    expect(activeSql).not.toContain("LEFT JOIN public.profiles p");

    // 2-arg auth_has_clinic_role (EXACT signature preserved for 0001–0019 policies)
    // Delegates to scoped helper with p_allow_owner_exception = false (fail closed)
    // Extract just the 2-arg function definition (before the next CREATE OR REPLACE)
    const twoArgFnStart = sql.indexOf("CREATE OR REPLACE FUNCTION public.auth_has_clinic_role(\n  target_clinic_id UUID,\n  allowed_roles public.clinic_role[]\n)");
    const twoArgFnEnd = sql.indexOf("CREATE OR REPLACE FUNCTION", twoArgFnStart + 1);
    const twoArgFn = twoArgFnEnd !== -1 ? sql.slice(twoArgFnStart, twoArgFnEnd) : sql.slice(twoArgFnStart);
    expect(twoArgFn).toContain("target_clinic_id UUID");
    expect(twoArgFn).toContain("allowed_roles public.clinic_role[]");
    expect(twoArgFn).not.toContain("p_allow_owner_exception");
    expect(twoArgFn).toContain("public.auth_has_clinic_role_scoped(target_clinic_id, allowed_roles, false)");
    expect(twoArgFn).toContain("RETURNS BOOLEAN");
    expect(twoArgFn).toContain("SECURITY DEFINER");
    expect(twoArgFn).toContain("SET search_path = public, pg_temp");
    // Grant for 2-arg signature
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.auth_has_clinic_role(UUID, public.clinic_role[])");
    expect(sql).toContain("TO anon, authenticated, service_role;");

    // Grant for scoped 3-arg signature
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.auth_has_clinic_role_scoped(UUID, public.clinic_role[], BOOLEAN)");
    expect(sql).toContain("TO anon, authenticated, service_role;");

    // Hardened auth_is_platform_admin with MFA & email
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.auth_is_platform_admin()");
    expect(sql).toContain("public.auth_is_aal2()");
    expect(sql).toContain("public.auth_email_confirmed()");

    // Patient portal RLS hardening: remove portal_user_id from UPDATE policy
    expect(sql).toContain("DROP POLICY IF EXISTS patients_staff_or_portal_update ON public.patients;");
    expect(sql).toContain("CREATE POLICY patients_staff_update ON public.patients");
    const createPolicyIdx = sql.indexOf("CREATE POLICY patients_staff_update");
    const semicolonIdx = sql.indexOf(";", createPolicyIdx);
    const patientsStaffUpdatePolicy = semicolonIdx !== -1
      ? sql.slice(createPolicyIdx, semicolonIdx + 1)
      : sql.slice(createPolicyIdx);
    expect(patientsStaffUpdatePolicy).not.toContain("portal_user_id = auth.uid()");

    // Clinic sensitive columns: strengthened trigger blocks owner modifications
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.guard_clinic_sensitive_columns()");
    expect(sql).toContain("auth.uid() IS NULL");
    expect(sql).toContain("public.auth_is_platform_admin()");
    expect(sql).toContain("NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id");
    expect(sql).toContain("NEW.subscription_id IS DISTINCT FROM OLD.subscription_id");
    expect(sql).toContain("NEW.deleted_at IS DISTINCT FROM OLD.deleted_at");
    expect(sql).toContain("NEW.status IS DISTINCT FROM OLD.status");
    expect(sql).toContain("Clinic status, subscription, ownership, and deletion state are managed server-side only");
    expect(sql).toContain("DROP TRIGGER IF EXISTS trg_guard_clinic_sensitive_columns ON public.clinics;");
    expect(sql).toContain("CREATE TRIGGER trg_guard_clinic_sensitive_columns");
    expect(sql).toContain("BEFORE UPDATE ON public.clinics");
    expect(sql).toContain("FOR EACH ROW EXECUTE FUNCTION public.guard_clinic_sensitive_columns()");

    // Explicitly allowed read/export/billing SELECT policies using scoped helper with true
    // 8a. clinics_owner_read
    expect(sql).toContain("DROP POLICY IF EXISTS clinics_owner_read ON public.clinics;");
    expect(sql).toContain("CREATE POLICY clinics_owner_read ON public.clinics");
    expect(sql).toContain("public.auth_has_clinic_role_scoped(");
    expect(sql).toContain("ARRAY['owner']::public.clinic_role[]");
    expect(sql).toContain("true");
    // 8b. subscriptions_owner_read
    expect(sql).toContain("DROP POLICY IF EXISTS subscriptions_owner_read ON public.subscriptions;");
    expect(sql).toContain("CREATE POLICY subscriptions_owner_read ON public.subscriptions");
    expect(sql).toContain("public.auth_has_clinic_role_scoped(");
    expect(sql).toContain("ARRAY['owner']::public.clinic_role[]");
    expect(sql).toContain("true");

    // Explicit grants
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.auth_is_aal2() TO anon, authenticated, service_role;");
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.auth_email_confirmed() TO anon, authenticated, service_role;");
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.auth_has_clinic_role_scoped(UUID, public.clinic_role[], BOOLEAN)");
    expect(sql).toContain("TO anon, authenticated, service_role;");
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.auth_has_clinic_role(UUID, public.clinic_role[])");
    expect(sql).toContain("TO anon, authenticated, service_role;");
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.auth_is_platform_admin() TO anon, authenticated, service_role;");
  });

  it("adds transactional RPCs for booking, reschedule, and clinic creation in 0021", () => {
    const sql = readMigration("0021_transactional_rpcs_booking_reschedule_clinic.sql");

    // Extended exclusion constraint to cover 'rescheduled'
    expect(sql).toContain("DROP CONSTRAINT IF EXISTS appointments_no_double_booking");
    expect(sql).toContain("ADD CONSTRAINT appointments_no_double_booking");
    expect(sql).toContain("status IN ('confirmed', 'checked_in', 'rescheduled')");

    // book_appointment RPC
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.book_appointment(");
    expect(sql).toContain("p_clinic_id UUID");
    expect(sql).toContain("p_treatment_id UUID");
    expect(sql).toContain("p_dentist_membership_id UUID");
    expect(sql).toContain("p_starts_at TIMESTAMPTZ");
    expect(sql).toContain("p_full_name TEXT");
    expect(sql).toContain("p_email TEXT");
    expect(sql).toContain("p_phone TEXT");
    expect(sql).toContain("RETURNS TABLE");
    expect(sql).toContain("appointment_id UUID");
    expect(sql).toContain("patient_id UUID");
    expect(sql).toContain("booking_type public.booking_type");
    expect(sql).toContain("starts_at TIMESTAMPTZ");
    expect(sql).toContain("ends_at TIMESTAMPTZ");
    expect(sql).toContain("status public.appointment_status");
    expect(sql).toContain("SECURITY DEFINER");
    expect(sql).toContain("SET search_path = public, pg_temp");
    // Patient upsert with phone-match
    expect(sql).toContain("ON CONFLICT (clinic_id, email) WHERE deleted_at IS NULL DO UPDATE");
    // Double-booking exclusion
    expect(sql).toContain("sqlstate '23P01'");
    // Grant to service_role only
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.book_appointment(");
    expect(sql).toContain("TO service_role");

    // reschedule_appointment RPC
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.reschedule_appointment(");
    expect(sql).toContain("p_appointment_id UUID");
    expect(sql).toContain("p_new_starts_at TIMESTAMPTZ");
    expect(sql).toContain("p_new_dentist_membership_id UUID");
    expect(sql).toContain("p_new_status public.appointment_status");
    expect(sql).toContain("p_cancellation_reason TEXT");
    expect(sql).toContain("p_actor_user_id UUID");
    expect(sql).toContain("RETURNS TABLE");
    expect(sql).toContain("reminder_sent_at = CASE");
    expect(sql).toContain("WHEN p_new_starts_at IS NOT NULL AND p_new_starts_at <> v_appt.starts_at THEN NULL");
    expect(sql).toContain("FOR UPDATE"); // optimistic lock
    expect(sql).toContain("pg_advisory_xact_lock"); // advisory lock per dentist
    expect(sql).toContain("public.assert_dentist_available_for_window");
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.reschedule_appointment(");
    expect(sql).toContain("TO service_role");

    // Helper: is_valid_appointment_transition
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.is_valid_appointment_transition(");
    expect(sql).toContain("p_from public.appointment_status");
    expect(sql).toContain("p_to public.appointment_status");
    expect(sql).toContain("RETURNS BOOLEAN");
    expect(sql).toContain("IMMUTABLE");

    // create_clinic_with_defaults RPC
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.create_clinic_with_defaults(");
    expect(sql).toContain("p_owner_user_id UUID");
    expect(sql).toContain("p_name TEXT");
    expect(sql).toContain("p_slug TEXT");
    expect(sql).toContain("p_timezone TEXT");
    expect(sql).toContain("p_also_dentist BOOLEAN");
    expect(sql).toContain("RETURNS TABLE");
    expect(sql).toContain("clinic_id UUID");
    expect(sql).toContain("membership_id UUID");
    expect(sql).toContain("SECURITY DEFINER");
    expect(sql).toContain("SET search_path = public, pg_temp");
    // FOR UPDATE on subscription row
    expect(sql).toContain("FOR UPDATE");
    // Default schedule seeding Mon-Fri
    expect(sql).toContain("VALUES (1),(2),(3),(4),(5)");
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.create_clinic_with_defaults(");
    expect(sql).toContain("TO service_role");
  });

  it("restores owner-only access to locked/suspended clinics in 0017 without weakening RLS", () => {
    const sql = readMigration("0017_restore_locked_clinic_owner_access.sql");

    // Defines the same helper signature and security properties as 0015.
    expect(sql).toContain(
      "CREATE OR REPLACE FUNCTION public.auth_has_clinic_role(",
    );
    expect(sql).toContain("target_clinic_id UUID,");
    expect(sql).toContain("allowed_roles public.clinic_role[]");
    expect(sql).toContain("RETURNS BOOLEAN");
    expect(sql).toContain("STABLE");
    expect(sql).toContain("SECURITY DEFINER");
    expect(sql).toContain("SET search_path = public, pg_temp");

    // Owner exception supersedes 0015's active-only status check, but only for
    // the clinic's own owner (auth.uid()), never for staff.
    expect(sql).toContain("c.deleted_at IS NULL");
    expect(sql).toContain(
      "AND (c.status = 'active' OR c.owner_user_id = auth.uid())",
    );

    // Active membership + role overlap remain mandatory (no cross-tenant or
    // role bypass).
    expect(sql).toContain("cm.user_id = auth.uid()");
    expect(sql).toContain("cm.status = 'active'");
    expect(sql).toContain("cm.roles && allowed_roles");

    // Explicit grants mirrored from 0010.
    expect(sql).toContain(
      "REVOKE ALL ON FUNCTION public.auth_has_clinic_role(UUID, public.clinic_role[]) FROM PUBLIC;",
    );
    expect(sql).toContain(
      "GRANT EXECUTE ON FUNCTION public.auth_has_clinic_role(UUID, public.clinic_role[])\n  TO anon, authenticated, service_role;",
    );

    // Guard against accidentally broadening the exception to all non-deleted
    // clinic statuses without the owner check.
    expect(sql).not.toMatch(/AND\s+c\.status\s*=\s*'active'\s*\n\s*AND\s+c\.deleted_at/);
  });

  it("revokes direct audit-log inserts and preserves payment markers in 0014", () => {
    const sql = readMigration("0014_audit_log_and_retention_hardening.sql");

    expect(sql).toContain(
      "DROP POLICY IF EXISTS activity_logs_staff_insert ON public.clinic_activity_logs;",
    );
    expect(sql).toContain(
      "REVOKE INSERT, UPDATE, DELETE ON public.clinic_activity_logs FROM anon, authenticated;",
    );
    expect(sql).toContain("AND id NOT LIKE 'payment:%'");
    expect(sql).toContain("SET search_path = public, pg_temp");
    expect(sql).toContain(
      "REVOKE ALL ON FUNCTION public.cleanup_webhook_events() FROM PUBLIC, anon, authenticated;",
    );
    expect(sql).toContain(
      "GRANT EXECUTE ON FUNCTION public.cleanup_webhook_events() TO service_role;",
    );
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

  it("defines clinic-assets bucket and owner/manager write RLS policies in 0008", () => {
    const sql = readMigration("0008_storage_buckets_and_policies.sql");

    // Public read bucket for website assets must exclude SVG (stored-XSS vector).
    expect(sql).toContain("'clinic-assets'");
    expect(sql).toContain("ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']");
    expect(sql).not.toContain("'image/svg+xml'");

    for (const policy of [
      "Public read clinic assets for active clinics",
      "Owners/managers upload clinic assets",
      "Owners/managers update clinic assets",
      "Owners/managers delete clinic assets",
    ]) {
      expect(sql).toContain(`CREATE POLICY "${policy}"`);
      const start = sql.indexOf(`CREATE POLICY "${policy}"`);
      const next = sql.indexOf("CREATE POLICY", start + 1);
      const body = sql.slice(start, next === -1 ? undefined : next);
      expect(body, `${policy} bucket scope`).toContain(
        "bucket_id = 'clinic-assets'",
      );
      expect(body, `${policy} clinic folder check`).toContain(
        "(storage.foldername(name))[1]",
      );
      if (policy !== "Public read clinic assets for active clinics") {
        expect(body, `${policy} owner/manager guard`).toContain(
          "ARRAY['owner'::public.clinic_role]",
        );
        expect(body, `${policy} manager guard`).toContain(
          "ARRAY['manager'::public.clinic_role]",
        );
        expect(body, `${policy} active membership`).toContain(
          "cm.status = 'active'",
        );
      }
    }
  });

  it("fixes clinic_activity_logs append-only trigger for FK NULL transition in 0023", () => {
    const sql = readMigration("0023_fix_audit_log_append_only_trigger.sql");

    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()");
    expect(sql).toContain("OLD.actor_user_id IS NOT NULL");
    expect(sql).toContain("AND NEW.actor_user_id IS NULL");
    // Must freeze every other column when allowing the FK SET NULL update.
    for (const col of [
      "clinic_id",
      "action",
      "entity_type",
      "entity_id",
      "summary",
      "created_at",
    ]) {
      expect(sql).toContain(`OLD.${col}`);
      expect(sql).toContain(`NEW.${col}`);
    }
    expect(sql).toContain("trg_prevent_audit_log_update");
    expect(sql).toContain("trg_prevent_audit_log_delete");
    expect(sql).toContain(
      "REVOKE UPDATE, DELETE ON public.clinic_activity_logs FROM anon, authenticated;",
    );
  });

  it("defines audit_outbox retry table and service_role-only RPCs in 0024", () => {
    const sql = readMigration("0024_audit_outbox_and_retry.sql");

    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.audit_outbox");
    expect(sql).toContain(
      "CHECK (target_table IN ('clinic_activity_logs', 'account_security_events'))",
    );
    expect(sql).toContain("CREATE INDEX IF NOT EXISTS idx_audit_outbox_pending");
    expect(sql).toContain("WHERE resolved_at IS NULL");
    expect(sql).toContain("trg_audit_outbox_append_only");
    expect(sql).toContain(
      "REVOKE UPDATE, DELETE ON public.audit_outbox FROM anon, authenticated;",
    );
    expect(sql).toContain(
      "REVOKE ALL ON FUNCTION public.enqueue_audit_outbox(TEXT, JSONB, TEXT, TEXT) FROM PUBLIC, anon, authenticated;",
    );
    expect(sql).toContain(
      "GRANT EXECUTE ON FUNCTION public.enqueue_audit_outbox(TEXT, JSONB, TEXT, TEXT) TO service_role;",
    );
    expect(sql).toContain(
      "REVOKE ALL ON FUNCTION public.retry_audit_outbox(INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;",
    );
    expect(sql).toContain(
      "GRANT EXECUTE ON FUNCTION public.retry_audit_outbox(INTEGER, INTEGER) TO service_role;",
    );
    expect(sql).toContain("cron.schedule('audit-outbox-retry'");
  });

  it("fixes cleanup_rate_limits window_reset_at column and schedules cron jobs in 0025", () => {
    const sql = readMigration("0025_fix_rate_limits_cleanup_and_schedule.sql");
    const rollbackIdx = sql.indexOf("-- Rollback");
    const activeSql = rollbackIdx !== -1 ? sql.slice(0, rollbackIdx) : sql;

    expect(activeSql).toContain("WHERE window_reset_at < now() - interval '1 day';");
    expect(activeSql).not.toContain("window_start <");
    expect(activeSql).toContain("SECURITY DEFINER");
    expect(activeSql).toContain("SET search_path = public, pg_temp");
    expect(activeSql).toContain(
      "REVOKE ALL ON FUNCTION public.cleanup_rate_limits() FROM PUBLIC, anon, authenticated;",
    );
    expect(activeSql).toContain(
      "GRANT EXECUTE ON FUNCTION public.cleanup_rate_limits() TO service_role;",
    );
    expect(activeSql).toContain("cron.schedule('rate-limits-cleanup'");
    expect(activeSql).toContain("cron.schedule('webhook-events-cleanup'");
    expect(activeSql).toContain("EXCEPTION WHEN undefined_function THEN");
  });

  it("hardens audit_outbox RLS, trigger search_path, claim_webhook_event, and clinic-assets policies in 0026", () => {
    const sql = readMigration("0026_forensic_sql_rls_and_rpc_fixes.sql");

    expect(sql).toContain("ALTER TABLE public.audit_outbox ENABLE ROW LEVEL SECURITY;");
    expect(sql).toContain("REVOKE ALL ON public.audit_outbox FROM PUBLIC, anon, authenticated;");
    expect(sql).toContain("RETURNING TRUE INTO v_claimed;");
    expect(sql).toContain("RETURN COALESCE(v_claimed, FALSE);");
    expect(sql).toContain("SET search_path = public, pg_temp");
    expect(sql).toContain("DROP POLICY IF EXISTS \"Owners/managers upload clinic assets\" ON storage.objects;");
    expect(sql).toContain("public.auth_has_clinic_role(");
    expect(sql).toContain("pg_trigger_depth() > 1");
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.prevent_audit_log_mutation() FROM PUBLIC, anon, authenticated;");
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.prevent_audit_outbox_mutation() FROM PUBLIC, anon, authenticated;");
  });
});
