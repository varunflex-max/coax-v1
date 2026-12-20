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
    <div className="min-h-screen bg-coax-bg">
      <AppHeader />
      <main className="mx-auto max-w-md px-6 py-10">
        <Card
          title="Set a New Password"
          description="Choose a new password for your COAX account."
        >
          {state === "checking" && (
            <p className="text-sm text-coax-muted">
              Validating your password reset link…
            </p>
          )}

          {state === "unavailable" && (
            <div className="space-y-4">
              <Alert tone="danger" title="Reset link unavailable">
                This password reset link is invalid or has expired. Request a
                new reset email from the owner sign-in page.
              </Alert>
              <Link
                href="/onboarding/owner"
                className="inline-flex min-h-11 items-center text-sm font-medium text-coax-primary hover:text-coax-primary-hover"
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
                href="/onboarding/owner"
                className="inline-flex min-h-11 items-center text-sm font-medium text-coax-primary hover:text-coax-primary-hover"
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
