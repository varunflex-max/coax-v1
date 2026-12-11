import { NextRequest, NextResponse } from "next/server";
import { sanitizeAuthRedirectPath } from "@/lib/auth/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const safeNext = sanitizeAuthRedirectPath(
    request.nextUrl.searchParams.get("next"),
  );

  if (code) {
    try {
      const supabase = await createSupabaseServerClient();
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) {
        return NextResponse.redirect(
          new URL("/onboarding/owner?authError=callback_failed", request.url),
        );
      }
    } catch {
      return NextResponse.redirect(
        new URL("/onboarding/owner?authError=callback_failed", request.url),
      );
    }
  }

  return NextResponse.redirect(new URL(safeNext, request.url));
}
