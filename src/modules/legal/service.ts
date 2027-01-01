import { createHash } from "node:crypto";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/server/errors/app-error";
import { recordAccountSecurityEvent } from "@/server/logging/audit";
import {
  CURRENT_LEGAL_VERSION,
  LEGAL_DOC_TYPES,
  canonicalLegalDocumentText,
  getLegalDocument,
  type LegalDocType,
} from "./documents";

export const LEGAL_CONTEXTS = [
  "signup",
  "onboarding",
  "checkout",
  "cookie_banner",
  "staff_onboarding",
  "account",
] as const;
export type LegalContext = (typeof LEGAL_CONTEXTS)[number];

export function hashLegalDocument(type: LegalDocType): string {
  return createHash("sha256")
    .update(canonicalLegalDocumentText(getLegalDocument(type)))
    .digest("hex");
}

export const legalAcceptanceInputSchema = z.object({
  docTypes: z.array(z.enum(LEGAL_DOC_TYPES)).min(1).max(3),
  context: z.enum(LEGAL_CONTEXTS).default("account"),
  clinicId: z.string().uuid().optional(),
});

export type LegalAcceptanceRow = {
  doc_type: LegalDocType;
  doc_version: string;
  content_hash: string;
};

/**
 * Verifies that a caller-supplied clinic reference on a legal acceptance
 * actually belongs to the signed-in user. Must be called with the user-scoped
 * client so RLS applies in addition to the explicit predicate. Fails closed
 * when the lookup errors or no ACTIVE membership exists.
 */
export async function assertLegalAcceptanceClinicMembership(
  supabase: SupabaseClient,
  params: { userId: string; clinicId: string },
): Promise<void> {
  const { data, error } = await supabase
    .from("clinic_memberships")
    .select("id")
    .eq("clinic_id", params.clinicId)
    .eq("user_id", params.userId)
    .eq("status", "active")
    .maybeSingle();

  if (error) {
    throw new AppError(
      "INTERNAL_ERROR",
      "Unable to verify clinic membership for legal acceptance.",
    );
  }

  if (!data) {
    throw new AppError(
      "FORBIDDEN",
      "You do not belong to the requested clinic.",
    );
  }
}

/**
 * Appends acceptance records for the current versions of the requested legal
 * documents. Must be called with a service-role client: the
 * legal_acceptances table has no INSERT policy for API roles.
 */
export async function recordLegalAcceptances(
  supabase: SupabaseClient,
  params: {
    userId: string;
    docTypes: LegalDocType[];
    context: LegalContext;
    clinicId?: string | null;
    ipHash?: string | null;
  },
): Promise<LegalAcceptanceRow[]> {
  const uniqueTypes = Array.from(new Set(params.docTypes));
  const rows = uniqueTypes.map((type) => ({
    user_id: params.userId,
    clinic_id: params.clinicId ?? null,
    doc_type: type,
    doc_version: CURRENT_LEGAL_VERSION,
    content_hash: hashLegalDocument(type),
    context: params.context,
    ip_hash: params.ipHash ?? null,
  }));

  const { error } = await supabase.from("legal_acceptances").insert(rows);
  if (error) {
    throw new AppError(
      "INTERNAL_ERROR",
      "Unable to record legal acceptance. Please try again.",
    );
  }

  await recordAccountSecurityEvent(supabase, {
    userId: params.userId,
    eventType: "legal.accepted",
    metadata: {
      context: params.context,
      docTypes: uniqueTypes.join(","),
      version: CURRENT_LEGAL_VERSION,
    },
  });

  return rows.map((row) => ({
    doc_type: row.doc_type as LegalDocType,
    doc_version: row.doc_version,
    content_hash: row.content_hash,
  }));
}

/** True when the user has a recorded acceptance of the current Terms version. */
export async function hasAcceptedCurrentTerms(
  supabase: SupabaseClient,
  userId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("legal_acceptances")
    .select("doc_version")
    .eq("user_id", userId)
    .eq("doc_type", "terms")
    .eq("doc_version", CURRENT_LEGAL_VERSION)
    .limit(1);

  if (error) {
    throw new AppError("INTERNAL_ERROR", "Unable to verify legal acceptance status.");
  }
  return Array.isArray(data) && data.length > 0;
}

/**
 * Gates agreement-bearing actions. When the client sent an explicit
 * affirmative acceptance, records Terms + Privacy acceptance for the current
 * version; otherwise requires a previously recorded current acceptance.
 */
export async function ensureTermsAccepted(params: {
  supabase: SupabaseClient;
  userId: string;
  acceptedNow: boolean;
  context: LegalContext;
  clinicId?: string | null;
  ipHash?: string | null;
}): Promise<void> {
  if (params.acceptedNow) {
    await recordLegalAcceptances(params.supabase, {
      userId: params.userId,
      docTypes: ["terms", "privacy"],
      context: params.context,
      clinicId: params.clinicId ?? null,
      ipHash: params.ipHash ?? null,
    });
    return;
  }

  const alreadyAccepted = await hasAcceptedCurrentTerms(
    params.supabase,
    params.userId,
  );
  if (!alreadyAccepted) {
    throw new AppError(
      "VALIDATION_ERROR",
      "You must accept the current Terms of Service and Privacy Notice to continue.",
    );
  }
}
