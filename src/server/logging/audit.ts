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
