import { createSupabaseServerClient } from "@/lib/supabase/server";
import { AppError } from "@/server/errors/app-error";

export interface AuthenticatedUser {
  id: string;
  email: string;
  /**
   * True when Supabase Auth has a confirmed email for this user. The patient
   * portal matches records by email, so email-based linkage is only safe for
   * confirmed addresses (an unverified signup must not claim a patient's
   * appointments simply by typing their email).
   */
  emailConfirmed: boolean;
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
    emailConfirmed: Boolean(user.email_confirmed_at),
  };
}

/**
 * Requires an authenticated user whose email address is confirmed.
 * Unconfirmed accounts are limited to the verification/resend flow and may
 * not start trials, register clinics, join staff rosters, or pay.
 */
export async function requireVerifiedUser(): Promise<AuthenticatedUser> {
  const user = await requireAuthenticatedUser();
  if (!user.emailConfirmed) {
    throw new AppError(
      "FORBIDDEN",
      "Verify your email address before continuing. Check your inbox for the confirmation link.",
    );
  }
  return user;
}

export async function getOptionalUser(): Promise<AuthenticatedUser | null> {
  try {
    return await requireAuthenticatedUser();
  } catch {
    return null;
  }
}
