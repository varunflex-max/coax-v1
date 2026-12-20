import type { SupabaseClient } from "@supabase/supabase-js";

export interface AuditEventInput {
  clinicId: string;
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  summary: string;
}

/**
 * Records an append-only clinic activity/audit event.
 * Never stores passwords, tokens, or sensitive clinical note bodies.
 */
export async function recordClinicAuditEvent(
  supabase: SupabaseClient,
  event: AuditEventInput,
): Promise<void> {
  const { error } = await supabase.from("clinic_activity_logs").insert({
    clinic_id: event.clinicId,
    actor_user_id: event.actorUserId,
    action: event.action,
    entity_type: event.entityType,
    entity_id: event.entityId ?? null,
    summary: event.summary.slice(0, 280),
  });

  if (error) {
    // Log sanitized error server-side without breaking primary transaction if non-fatal.
    console.error("[audit] Failed to record clinic activity:", error.code);
  }
}

export type AccountSecurityEventType =
  | "legal.accepted"
  | "legal.consent_recorded"
  | "step_up.granted"
  | "step_up.failed"
  | "email.verification_resent"
  | "mfa.enrolled"
  | "mfa.unenrolled";

/**
 * Records an account-level compliance or security event.
 * Metadata must never contain passwords, tokens, secrets, or PHI.
 */
export async function recordAccountSecurityEvent(
  supabase: SupabaseClient,
  event: {
    userId: string;
    eventType: AccountSecurityEventType;
    metadata?: Record<string, string | number | boolean | null>;
  },
): Promise<void> {
  const { error } = await supabase.from("account_security_events").insert({
    user_id: event.userId,
    event_type: event.eventType,
    metadata: event.metadata ?? {},
  });
  if (error) {
    console.error(
      "[audit] Failed to record account security event:",
      error.code,
    );
  }
}
