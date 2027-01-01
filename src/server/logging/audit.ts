import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { redactSensitiveFields } from "@/server/logging/api-logger";

export interface AuditEventInput {
  clinicId: string;
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  summary: string;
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
 * Internal: Attempts direct insert to clinic_activity_logs.
 * Returns null on success, or error details on failure.
 */
async function tryInsertClinicAuditEvent(
  admin: SupabaseClient,
  event: AuditEventInput,
): Promise<{ errorCode: string; errorMessage: string } | null> {
  const { error } = await admin.from("clinic_activity_logs").insert({
    clinic_id: event.clinicId,
    actor_user_id: event.actorUserId,
    action: event.action,
    entity_type: event.entityType,
    entity_id: event.entityId ?? null,
    summary: event.summary.slice(0, 280),
  });

  if (error) {
    return { errorCode: error.code, errorMessage: error.message };
  }
  return null;
}

/**
 * Internal: Attempts direct insert to account_security_events.
 * Returns null on success, or error details on failure.
 */
async function tryInsertAccountSecurityEvent(
  supabase: SupabaseClient,
  event: {
    userId: string;
    eventType: AccountSecurityEventType;
    metadata?: Record<string, string | number | boolean | null>;
  },
): Promise<{ errorCode: string; errorMessage: string } | null> {
  const { error } = await supabase.from("account_security_events").insert({
    user_id: event.userId,
    event_type: event.eventType,
    metadata: event.metadata ?? {},
  });

  if (error) {
    return { errorCode: error.code, errorMessage: error.message };
  }
  return null;
}

/**
 * Internal: Enqueues a failed audit event to the outbox table for async retry.
 * This is the safety net — if both direct insert and outbox enqueue fail,
 * we log a critical alert but never throw (audit must not break primary flow).
 */
async function enqueueToOutbox(
  admin: SupabaseClient,
  targetTable: "clinic_activity_logs" | "account_security_events",
  payload: Record<string, unknown>,
  errorCode: string,
  errorMessage: string,
): Promise<void> {
  try {
    const { error: outboxRpcError } = await admin.rpc("enqueue_audit_outbox", {
      p_target_table: targetTable,
      p_payload: payload,
      p_error_code: errorCode,
      p_error_message: errorMessage,
    });
    if (outboxRpcError) {
      console.error("[AUDIT_ALERT] Outbox enqueue failed — audit event lost:", {
        targetTable,
        payload: redactSensitiveFields(payload),
        originalError: { code: errorCode },
        outboxError: { code: outboxRpcError.code },
        timestamp: new Date().toISOString(),
      });
    }
  } catch (outboxErr) {
    // CRITICAL: Both direct write and outbox failed. Log structured alert.
    // This should trigger monitoring (e.g., Sentry, PagerDuty) via structured logging.
    console.error("[AUDIT_ALERT] Outbox enqueue failed — audit event lost:", {
      targetTable,
      payload: redactSensitiveFields(payload),
      originalError: { code: errorCode },
      outboxError: outboxErr instanceof Error ? outboxErr.name : "UNKNOWN_ERROR",
      timestamp: new Date().toISOString(),
    });
  }
}

/**
 * Records an append-only clinic activity/audit event.
 * Writes use the service-role client intentionally: direct client INSERTs on
 * clinic_activity_logs are revoked by migration 0014 so members cannot forge
 * audit entries via PostgREST. Callers must therefore invoke this only after
 * server-side authentication/authorization checks.
 * Never stores passwords, tokens, or sensitive clinical note bodies.
 *
 * On direct insert failure: enqueues to audit_outbox for async retry (M-06).
 * On outbox failure: logs critical ALERT (structured for monitoring).
 * Never throws — audit is non-blocking for the primary transaction.
 */
export async function recordClinicAuditEvent(
  event: AuditEventInput,
): Promise<void> {
  const admin = createSupabaseAdminClient();

  // Try direct insert first
  const directErr = await tryInsertClinicAuditEvent(admin, event);

  if (!directErr) {
    return; // Success
  }

  // Direct insert failed — enqueue to outbox for retry
  const payload = {
    clinic_id: event.clinicId,
    actor_user_id: event.actorUserId ?? "",
    action: event.action,
    entity_type: event.entityType,
    entity_id: event.entityId ?? "",
    summary: event.summary.slice(0, 280),
  };

  await enqueueToOutbox(admin, "clinic_activity_logs", payload, directErr.errorCode, directErr.errorMessage);
}

/**
 * Records an account-level compliance or security event.
 * Metadata must never contain passwords, tokens, secrets, or PHI.
 *
 * On direct insert failure: enqueues to audit_outbox for async retry (M-06).
 * On outbox failure: logs critical ALERT (structured for monitoring).
 * Never throws — audit is non-blocking for the primary transaction.
 */
export async function recordAccountSecurityEvent(
  supabase: SupabaseClient,
  event: {
    userId: string;
    eventType: AccountSecurityEventType;
    metadata?: Record<string, string | number | boolean | null>;
  },
): Promise<void> {
  // Try direct insert first
  const directErr = await tryInsertAccountSecurityEvent(supabase, event);

  if (!directErr) {
    return; // Success
  }

  // Direct insert failed — enqueue to outbox for retry
  const admin = createSupabaseAdminClient();
  const payload = {
    user_id: event.userId,
    event_type: event.eventType,
    metadata: event.metadata ?? {},
  };

  await enqueueToOutbox(admin, "account_security_events", payload, directErr.errorCode, directErr.errorMessage);
}
