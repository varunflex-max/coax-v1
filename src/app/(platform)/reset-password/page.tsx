"use client";

import * as React from "react";
import Link from "next/link";
import { AppHeader } from "@/components/shell/AppHeader";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormControls";
import { Alert, Card } from "@/components/ui/Primitives";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type ResetState = "checking" | "ready" | "unavailable" | "done";

export default function ResetPasswordPage() {
  const [state, setState] = React.useState<ResetState>("checking");
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    let active = true;

    try {
      const supabase = createSupabaseBrowserClient();
      void supabase.auth
        .getSession()
        .then(({ data, error: sessionError }) => {
          if (!active) return;
          if (sessionError || !data.session) {
            setState("unavailable");
            return;
          }
          setState("ready");
        })
        .catch(() => {
          if (active) setState("unavailable");
        });
    } catch {
      setState("unavailable");
    }

    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setBusy(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: updateError } = await supabase.auth.updateUser({
        password,
      });
      if (updateError) {
        setError(updateError.message);
        return;
      }
      await supabase.auth.signOut();
      setPassword("");
      setConfirmPassword("");
      setState("done");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not update your password.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="coax-page-backdrop min-h-screen">
      <AppHeader />
      <main className="animate-coax-fade-up mx-auto max-w-md px-4 pt-28 pb-14 sm:px-6 sm:pt-32 sm:pb-16">
        <h1 className="font-display mb-4 text-center text-2xl font-semibold tracking-[-0.02em] text-coax-text">
          Set a New Password
        </h1>
        <Card
          description="Choose a new password for your COAX account."
        >
          {state === "checking" && (
            <div role="status" aria-live="polite" className="space-y-2">
              <div className="coax-skeleton h-5 w-48 rounded-lg" />
              <span className="sr-only">Validating your password reset link…</span>
            </div>
          )}

          {state === "unavailable" && (
            <div className="space-y-4">
              <Alert tone="danger" title="Reset link unavailable">
                This password reset link is invalid or has expired. Request a
                new reset email from the sign-in page.
              </Alert>
              <Link
                href="/login"
                className="inline-flex min-h-11 items-center rounded-md text-sm font-medium text-coax-primary hover:text-coax-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary focus-visible:ring-offset-2"
              >
                Return to sign in
              </Link>
            </div>
          )}

          {state === "done" && (
            <div className="space-y-4">
              <Alert tone="success" title="Password updated">
                Your password has been changed. Sign in with your new password.
              </Alert>
              <Link
                href="/login"
                className="inline-flex min-h-11 items-center rounded-md text-sm font-medium text-coax-primary hover:text-coax-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary focus-visible:ring-offset-2"
              >
                Go to sign in
              </Link>
            </div>
          )}

          {state === "ready" && (
            <form className="space-y-3" onSubmit={handleSubmit}>
              {error && <Alert tone="danger">{error}</Alert>}
              <Input
                id="new-password"
                label="New Password"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Minimum 8 characters"
              />
              <Input
                id="confirm-password"
                label="Confirm New Password"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                placeholder="Re-enter your new password"
              />
              <Button type="submit" className="w-full" disabled={busy}>
                {busy ? "Updating password…" : "Update Password"}
              </Button>
            </form>
          )}
        </Card>
      </main>
    </div>
  );
}
