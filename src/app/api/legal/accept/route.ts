import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { LEGAL_DOC_TYPES, getLegalDocument } from "@/modules/legal/documents";
import {
  hashLegalDocument,
  legalAcceptanceInputSchema,
  recordLegalAcceptances,
} from "@/modules/legal/service";
import { requireAuthenticatedUser } from "@/server/auth/session";
import { AppError, toErrorResponse } from "@/server/errors/app-error";
import {
  assertSameOrigin,
  getClientIp,
  hashIpForAudit,
} from "@/server/http/request";
import { checkRateLimit } from "@/server/rate-limit/limiter";

export async function GET() {
  return NextResponse.json({
    ok: true,
    data: {
      documents: LEGAL_DOC_TYPES.map((type) => {
        const document = getLegalDocument(type);
        return {
          type: document.type,
          title: document.title,
          version: document.version,
          effectiveDate: document.effectiveDate,
          contentHash: hashLegalDocument(type),
        };
      }),
    },
  });
}

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const ip = getClientIp(request);
    await checkRateLimit(`legal-accept:${ip}`, 20, 60_000);

    const user = await requireAuthenticatedUser();
    await checkRateLimit(`legal-accept:user:${user.id}`, 10, 60_000);

    const body = await request.json();
    const parsed = legalAcceptanceInputSchema.parse(body);

    // Clinic-scoped context is only accepted from the generic endpoint when
    // explicitly scoped to onboarding/account actions.
    if (parsed.clinicId && parsed.context === "cookie_banner") {
      throw new AppError("VALIDATION_ERROR", "Invalid acceptance context.");
    }

    const admin = createSupabaseAdminClient();
    const accepted = await recordLegalAcceptances(admin, {
      userId: user.id,
      docTypes: parsed.docTypes,
      context: parsed.context,
      clinicId: parsed.clinicId ?? null,
      ipHash: hashIpForAudit(ip),
    });

    return NextResponse.json(
      { ok: true, data: { accepted } },
      { status: 201 },
    );
  } catch (err) {
    return toErrorResponse(err, {
      endpoint: "/api/legal/accept",
      method: "POST",
    });
  }
}
