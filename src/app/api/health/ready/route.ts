import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

const READINESS_TIMEOUT_MS = 2000;

/**
 * Readiness check endpoint (/api/health/ready).
 * Verifies Supabase PostgreSQL connectivity with a bounded 2s timeout
 * and zero credential/internal error exposure.
 */
export async function GET() {
  try {
    const admin = createSupabaseAdminClient();

    const dbCheck = admin
      .from("clinics")
      .select("id", { count: "exact", head: true })
      .limit(1);

    let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutHandle = setTimeout(
        () => reject(new Error("Readiness timeout")),
        READINESS_TIMEOUT_MS,
      );
    });

    let result: Awaited<typeof dbCheck>;
    try {
      result = await Promise.race([dbCheck, timeoutPromise]);
    } finally {
      clearTimeout(timeoutHandle);
    }
    if (result.error) {
      return NextResponse.json(
        {
          ok: false,
          status: "degraded",
          timestamp: new Date().toISOString(),
        },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }

    // Public readiness probe: do not disclose dependency topology or latency.
    return NextResponse.json(
      {
        ok: true,
        status: "ready",
        timestamp: new Date().toISOString(),
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      {
        ok: false,
        status: "degraded",
        timestamp: new Date().toISOString(),
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
