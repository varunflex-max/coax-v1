import { createHash, randomBytes } from "crypto";
import { z } from "zod";
import { CLINIC_ROLES, type ClinicRole } from "@/lib/auth/roles";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";
import { requireAuthenticatedUser } from "@/server/auth/session";
import { requireClinicPermission } from "@/server/authorization/rbac";
import { AppError } from "@/server/errors/app-error";
import { recordClinicAuditEvent } from "@/server/logging/audit";
import { checkRateLimit } from "@/server/rate-limit/limiter";

const NON_OWNER_ROLES = CLINIC_ROLES.filter(
  (r): r is Exclude<ClinicRole, "owner"> => r !== "owner",
);

export const generateStaffCodeSchema = z.object({
  boundRole: z.enum(NON_OWNER_ROLES as [Exclude<ClinicRole, "owner">, ...Exclude<ClinicRole, "owner">[]]),
  invitedEmail: z.string().email().optional(),
});

export const redeemStaffCodeSchema = z.object({
  code: z.string().trim().min(8).max(64),
});

export function hashRegistrationCode(rawCode: string): string {
  return createHash("sha256")
    .update(rawCode.trim().toUpperCase())
    .digest("hex");
}

/**
 * Generates a single-use, 7-day expiring, role-bound registration code.
 * Plaintext code is returned once; only SHA-256 hash is stored.
 */
export async function generateStaffRegistrationCode(
  clinicId: string,
  input: unknown,
  now = new Date(),
) {
  const parsed = generateStaffCodeSchema.parse(input);
  const ctx = await requireClinicPermission(clinicId, "staff:manage");
  const supabase = await createSupabaseServerClient();

  const rawCode = `COAX-${randomBytes(6).toString("hex").toUpperCase()}`;
  const codeHash = hashRegistrationCode(rawCode);
  const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  const { data, error } = await supabase
    .from("staff_registration_codes")
    .insert({
      clinic_id: clinicId,
      code_hash: codeHash,
      bound_role: parsed.boundRole,
      invited_email: parsed.invitedEmail ?? null,
      expires_at: expiresAt.toISOString(),
      created_by: ctx.user.id,
    })
    .select("id, clinic_id, bound_role, invited_email, expires_at")
    .single();

  if (error || !data) {
    throw new AppError("INTERNAL_ERROR", "Unable to create registration code.");
  }

  await recordClinicAuditEvent(supabase, {
    clinicId,
    actorUserId: ctx.user.id,
    action: "staff_code.generated",
    entityType: "staff_registration_code",
    entityId: data.id,
    summary: `Generated 7-day invite code for role ${parsed.boundRole}`,
  });

  return {
    ...data,
    plaintextCode: rawCode,
  };
}

/**
 * Staff onboarding: redeems a single-use clinic code and assigns its bound role.
 * Never allows elevation to "owner".
 */
export async function redeemStaffRegistrationCode(
  input: unknown,
  now = new Date(),
) {
  const parsed = redeemStaffCodeSchema.parse(input);
  const user = await requireAuthenticatedUser();
  await checkRateLimit(`staff-code:${user.id}`, 10, 60_000);

  const codeHash = hashRegistrationCode(parsed.code);
  const admin = createSupabaseAdminClient();

  const { data: invite, error } = await admin
    .from("staff_registration_codes")
    .select("*")
    .eq("code_hash", codeHash)
    .is("used_at", null)
    .is("revoked_at", null)
    .single();

  if (error || !invite) {
    throw new AppError(
      "NOT_FOUND",
      "Invalid, already used, or revoked registration code.",
    );
  }

  if (new Date(invite.expires_at).getTime() <= now.getTime()) {
    throw new AppError("FORBIDDEN", "This registration code has expired.");
  }

  if (invite.bound_role === "owner") {
    throw new AppError(
      "FORBIDDEN",
      "Staff codes cannot grant Clinic Owner privileges.",
    );
  }

  if (
    invite.invited_email &&
    invite.invited_email.toLowerCase() !== user.email.toLowerCase()
  ) {
    throw new AppError(
      "FORBIDDEN",
      "This registration code was issued for a different email address.",
    );
  }

  // Atomically claim the single-use code before mutating membership
  const { data: claimedCode, error: claimError } = await admin
    .from("staff_registration_codes")
    .update({ used_by: user.id, used_at: now.toISOString() })
    .eq("id", invite.id)
    .is("used_at", null)
    .is("revoked_at", null)
    .select("id")
    .maybeSingle();

  if (claimError || !claimedCode) {
    throw new AppError(
      "CONFLICT",
      "This registration code has already been redeemed or revoked.",
    );
  }

  const { data: existingMembership } = await admin
    .from("clinic_memberships")
    .select("id, roles")
    .eq("clinic_id", invite.clinic_id)
    .eq("user_id", user.id)
    .maybeSingle();

  const nextRoles = Array.from(
    new Set([...(existingMembership?.roles ?? []), invite.bound_role]),
  );

  if (existingMembership) {
    const { error: updateErr } = await admin
      .from("clinic_memberships")
      .update({ roles: nextRoles, status: "active" })
      .eq("id", existingMembership.id);
    if (updateErr) {
      throw new AppError("INTERNAL_ERROR", "Unable to update clinic membership.");
    }
  } else {
    const { error: insertErr } = await admin.from("clinic_memberships").insert({
      clinic_id: invite.clinic_id,
      user_id: user.id,
      roles: nextRoles,
      status: "active",
    });
    if (insertErr) {
      throw new AppError("INTERNAL_ERROR", "Unable to create clinic membership.");
    }
  }

  await recordClinicAuditEvent(admin, {
    clinicId: invite.clinic_id,
    actorUserId: user.id,
    action: "staff.joined",
    entityType: "clinic_membership",
    summary: `Staff member joined with bound role ${invite.bound_role}`,
  });

  return {
    clinicId: invite.clinic_id as string,
    boundRole: invite.bound_role as ClinicRole,
    roles: nextRoles as ClinicRole[],
  };
}

export async function revokeStaffRegistrationCode(
  clinicId: string,
  codeId: string,
) {
  const ctx = await requireClinicPermission(clinicId, "staff:manage");
  const supabase = await createSupabaseServerClient();

  const { error } = await supabase
    .from("staff_registration_codes")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", codeId)
    .eq("clinic_id", clinicId)
    .is("used_at", null);

  if (error) {
    throw new AppError("INTERNAL_ERROR", "Unable to revoke registration code.");
  }

  await recordClinicAuditEvent(supabase, {
    clinicId,
    actorUserId: ctx.user.id,
    action: "staff_code.revoked",
    entityType: "staff_registration_code",
    entityId: codeId,
    summary: "Revoked unused staff registration code",
  });
}
