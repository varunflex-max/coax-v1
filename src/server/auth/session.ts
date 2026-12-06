import { createSupabaseServerClient } from "@/lib/supabase/server";
import { AppError } from "@/server/errors/app-error";

export interface AuthenticatedUser {
  id: string;
  email: string;
}

/**
 * Verifies the Supabase Auth JWT session on the server.
 * Never trusts client-supplied user IDs.
 */
export async function requireAuthenticatedUser(): Promise<AuthenticatedUser> {
  let supabase;
  try {
    supabase = await createSupabaseServerClient();
  } catch {
    throw new AppError(
      "UNAUTHORIZED",
      "Authentication service is not configured.",
    );
  }

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user || !user.email) {
    throw new AppError("UNAUTHORIZED", "Authentication required.");
  }

  return {
    id: user.id,
    email: user.email,
  };
}

export async function getOptionalUser(): Promise<AuthenticatedUser | null> {
  try {
    return await requireAuthenticatedUser();
  } catch {
    return null;
  }
}
