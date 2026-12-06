import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

const READINESS_TIMEOUT_MS = 2000;

/**
 * Readiness check endpoint (/api/health/ready).
 * Verifies Supabase PostgreSQL connectivity with a bounded 2s timeout
 * and zero credential/internal error exposure.
 */
export async function GET() {
  const startedAt = Date.now();
  try {
    const admin = createSupabaseAdminClient();

    const dbCheck = admin
      .from("clinics")
      .select("id", { count: "exact", head: true })
      .limit(1);

    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("Readiness timeout")), READINESS_TIMEOUT_MS),
    );

    const result = await Promise.race([dbCheck, timeout]);
    if (result.error) {
      return NextResponse.json(
        {
          ok: false,
          status: "degraded",
          db: "unavailable",
          timestamp: new Date().toISOString(),
        },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }

    return NextResponse.json(
      {
        ok: true,
        status: "ready",
        db: "connected",
        latencyMs: Date.now() - startedAt,
        timestamp: new Date().toISOString(),
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      {
        ok: false,
        status: "degraded",
        db: "unavailable",
        timestamp: new Date().toISOString(),
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
