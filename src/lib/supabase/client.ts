import { createBrowserClient } from "@supabase/ssr";
import { getPublicEnv, getSupabaseCookieOptions } from "@/lib/env";

/**
 * Browser-safe Supabase client using only public anon credentials.
 */
export function createSupabaseBrowserClient() {
  const env = getPublicEnv();
  if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY.",
    );
  }

  return createBrowserClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookieOptions: getSupabaseCookieOptions(),
  });
}
