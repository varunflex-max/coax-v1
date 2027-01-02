import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { CLINIC_ROLES, type ClinicRole } from "@/lib/auth/roles";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";
import { requireVerifiedUser } from "@/server/auth/session";
import { requireSensitiveStepUp } from "@/server/auth/step-up";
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
  await requireSensitiveStepUp(ctx.user);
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
      invited_email: parsed.invitedEmail?.toLowerCase() ?? null,
      expires_at: expiresAt.toISOString(),
      created_by: ctx.user.id,
    })
    .select("id, clinic_id, bound_role, invited_email, expires_at")
    .single();

  if (error || !data) {
    throw new AppError("INTERNAL_ERROR", "Unable to create registration code.");
  }

  await recordClinicAuditEvent({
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
 * Uses a single atomic UPDATE to claim the code (prevents race conditions).
 */
export async function redeemStaffRegistrationCode(
  input: unknown,
  now = new Date(),
) {
  const parsed = redeemStaffCodeSchema.parse(input);
  const user = await requireVerifiedUser();
  // Rate limit FIRST — before any code validation or DB lookups.
  await checkRateLimit(`staff-code:${user.id}`, 10, 60_000);

  const codeHash = hashRegistrationCode(parsed.code);
  const admin = createSupabaseAdminClient();

  // Validate BEFORE claiming. The claim is destructive (single-use), so
  // checking owner-bound/email eligibility only after the atomic UPDATE
  // would burn a legitimate code on a correctable mistake (e.g. signing in
  // with the wrong account) and leave the staffer locked out.
  const { data: candidate, error: lookupError } = await admin
    .from("staff_registration_codes")
    .select("id, clinic_id, bound_role, invited_email, expires_at, used_at, revoked_at")
    .eq("code_hash", codeHash)
    .maybeSingle();

  if (
    lookupError ||
    !candidate ||
    candidate.used_at !== null ||
    candidate.revoked_at !== null ||
    new Date(candidate.expires_at).getTime() <= now.getTime()
  ) {
    throw new AppError(
      "NOT_FOUND",
      "Invalid, already used, expired, or revoked registration code.",
    );
  }

  // Defense in depth: the DB CHECK already forbids owner-bound codes, but
  // never grant owner via redemption even if a row somehow exists.
  if (candidate.bound_role === "owner") {
    throw new AppError(
      "FORBIDDEN",
      "Staff codes cannot grant Clinic Owner privileges.",
    );
  }

  if (
    candidate.invited_email &&
    candidate.invited_email.toLowerCase() !== user.email.toLowerCase()
  ) {
    throw new AppError(
      "FORBIDDEN",
      "This registration code was issued for a different email address.",
    );
  }

  // Ensure the target clinic is active and not deleted before claiming.
  const { data: clinicRow, error: clinicErr } = await admin
    .from("clinics")
    .select("id, status, deleted_at")
    .eq("id", candidate.clinic_id)
    .is("deleted_at", null)
    .maybeSingle();

  if (clinicErr || !clinicRow || clinicRow.status !== "active") {
    throw new AppError(
      "FORBIDDEN",
      "This clinic is currently unavailable for staff onboarding.",
    );
  }

  // Reject inactive existing memberships before claiming the code so a
  // lower-privilege invite cannot silently reactivate prior higher roles.
  const { data: preExistingMembership } = await admin
    .from("clinic_memberships")
    .select("id, status")
    .eq("clinic_id", candidate.clinic_id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (preExistingMembership?.status === "inactive") {
    throw new AppError(
      "FORBIDDEN",
      "Your previous membership at this clinic was deactivated. Ask a Clinic Owner or Manager to reactivate your account.",
    );
  }

  // Atomic claim: single UPDATE with all validation predicates + RETURNING,
  // so a concurrent redemption of the same code loses cleanly here.
  const { data: claimedCode, error: claimError } = await admin
    .from("staff_registration_codes")
    .update({ used_by: user.id, used_at: now.toISOString() })
    .eq("id", candidate.id)
    .is("used_at", null)
    .is("revoked_at", null)
    .gt("expires_at", now.toISOString())
    .select("id, clinic_id, bound_role, invited_email")
    .maybeSingle();

  if (claimError || !claimedCode) {
    throw new AppError(
      "NOT_FOUND",
      "Invalid, already used, expired, or revoked registration code.",
    );
  }

  // If membership creation fails below, give the code back: a claimed code
  // whose membership write failed would otherwise be dead weight.
  const releaseClaim = async () => {
    try {
      await admin
        .from("staff_registration_codes")
        .update({ used_by: null, used_at: null })
        .eq("id", claimedCode.id)
        .eq("used_by", user.id);
    } catch {
      // Best effort; support can clear the claim manually by code id.
    }
  };

  const { data: existingMembership } = await admin
    .from("clinic_memberships")
    .select("id, roles, status")
    .eq("clinic_id", claimedCode.clinic_id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (existingMembership?.status === "inactive") {
    await releaseClaim();
    throw new AppError(
      "FORBIDDEN",
      "Your previous membership at this clinic was deactivated. Ask a Clinic Owner or Manager to reactivate your account.",
    );
  }

  const nextRoles = Array.from(
    new Set([...(existingMembership?.roles ?? []), claimedCode.bound_role]),
  );

  try {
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
        clinic_id: claimedCode.clinic_id,
        user_id: user.id,
        roles: nextRoles,
        status: "active",
      });
      if (insertErr?.code === "23505") {
        // Concurrent join created the membership row first; union our role
        // into it instead of failing the redemption.
        const { data: raced } = await admin
          .from("clinic_memberships")
          .select("id, roles")
          .eq("clinic_id", claimedCode.clinic_id)
          .eq("user_id", user.id)
          .maybeSingle();
        const merged = Array.from(
          new Set([...((raced?.roles as ClinicRole[] | undefined) ?? []), claimedCode.bound_role as ClinicRole]),
        );
        if (raced && !merged.includes("owner")) {
          const { error: mergeErr } = await admin
            .from("clinic_memberships")
            .update({ roles: merged, status: "active" })
            .eq("id", raced.id);
          if (mergeErr) {
            throw new AppError("INTERNAL_ERROR", "Unable to create clinic membership.");
          }
        } else if (!raced) {
          throw new AppError("INTERNAL_ERROR", "Unable to create clinic membership.");
        }
      } else if (insertErr) {
        throw new AppError("INTERNAL_ERROR", "Unable to create clinic membership.");
      }
    }
  } catch (err) {
    await releaseClaim();
    throw err;
  }

  // Give newly onboarded dentists a default working week (Mon-Fri 09:00-17:00)
  // when they have no schedule yet, so booking works immediately. Existing
  // schedules are preserved via ignoreDuplicates.
  if (claimedCode.bound_role === "dentist") {
    try {
      const { data: membership } = await admin
        .from("clinic_memberships")
        .select("id")
        .eq("clinic_id", claimedCode.clinic_id)
        .eq("user_id", user.id)
        .maybeSingle();
      if (membership?.id) {
        const defaultEntries = [1, 2, 3, 4, 5].map((dayOfWeek) => ({
          clinic_id: claimedCode.clinic_id,
          dentist_membership_id: membership.id,
          day_of_week: dayOfWeek,
          start_time: "09:00",
          end_time: "17:00",
          is_active: true,
        }));
        await admin.from("dentist_schedules").upsert(defaultEntries, {
          onConflict: "clinic_id,dentist_membership_id,day_of_week",
          ignoreDuplicates: true,
        });
      }
    } catch {
      // Best effort: owners/managers can configure working hours manually.
    }
  }

  await recordClinicAuditEvent({
    clinicId: claimedCode.clinic_id,
    actorUserId: user.id,
    action: "staff.joined",
    entityType: "clinic_membership",
    summary: `Staff member joined with bound role ${claimedCode.bound_role}`,
  });

  return {
    clinicId: claimedCode.clinic_id as string,
    boundRole: claimedCode.bound_role as ClinicRole,
    roles: nextRoles as ClinicRole[],
  };
}

export async function revokeStaffRegistrationCode(
  clinicId: string,
  codeId: string,
) {
  const ctx = await requireClinicPermission(clinicId, "staff:manage");
  await requireSensitiveStepUp(ctx.user);
  const supabase = await createSupabaseServerClient();

  const { data, error } = await supabase
    .from("staff_registration_codes")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", codeId)
    .eq("clinic_id", clinicId)
    .is("used_at", null)
    .is("revoked_at", null)
    .select("id")
    .maybeSingle();

  if (error) {
    throw new AppError("INTERNAL_ERROR", "Unable to revoke registration code.");
  }
  if (!data) {
    throw new AppError(
      "NOT_FOUND",
      "Unused registration code not found for this clinic.",
    );
  }

  await recordClinicAuditEvent({
    clinicId,
    actorUserId: ctx.user.id,
    action: "staff_code.revoked",
    entityType: "staff_registration_code",
    entityId: codeId,
    summary: "Revoked unused staff registration code",
  });
}
