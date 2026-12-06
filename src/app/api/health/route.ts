import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "coax-v1-backend",
    timestamp: new Date().toISOString(),
  });
}
