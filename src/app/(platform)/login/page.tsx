"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AppHeader } from "@/components/shell/AppHeader";
import { CoaxLogo } from "@/components/shared/CoaxLogo";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormControls";
import { Alert } from "@/components/ui/Primitives";
import { sanitizeAuthRedirectPath } from "@/lib/auth/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = React.useState<"login" | "reset">("login");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [nextPath, setNextPath] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [mfaFactorId, setMfaFactorId] = React.useState<string | null>(null);
  const [mfaCode, setMfaCode] = React.useState("");

  async function redirectAfterLogin() {
    if (nextPath) {
      router.push(nextPath);
      return;
    }

    // Send owners with an existing clinic straight into their admin workspace.
    try {
      const res = await fetch("/api/onboarding/owner", { cache: "no-store" });
      const json = await res.json();
      const firstClinic = json?.ok ? json.data?.clinics?.[0] : null;
      if (firstClinic?.slug) {
        router.push(`/site/${firstClinic.slug}/admin`);
        return;
      }
    } catch {
      // Fall through to /onboarding/owner if the lookup fails.
    }

    router.push("/onboarding/owner");
  }

  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const rawNext = params.get("next");
    // Without an explicit ?next=, keep nextPath null so a successful sign-in
    // can resolve the user's clinic and land on their admin workspace instead
    // of short-circuiting to the marketing home page.
    setNextPath(rawNext ? sanitizeAuthRedirectPath(rawNext) : null);
    if (params.get("authError") === "callback_failed") {
      setError("Sign-in link failed or expired. Please try again.");
    }
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setBusy(true);

    try {
      const supabase = createSupabaseBrowserClient();

      if (mode === "reset") {
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(
          email.trim(),
          {
            redirectTo: `${window.location.origin}/api/auth/callback?next=/reset-password`,
          },
        );
        if (resetError) {
          setError(resetError.message);
          return;
        }
        setMessage("Password reset link sent. Check your inbox.");
        return;
      }

      if (mfaFactorId) {
        const code = mfaCode.trim();
        if (!/^\d{6,8}$/.test(code)) {
          setError("Enter the 6-digit code from your authenticator app.");
          return;
        }
        const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({
          factorId: mfaFactorId,
          code,
        });
        if (verifyError) {
          setError(verifyError.message);
          return;
        }
        setMfaFactorId(null);
        setMfaCode("");
        await redirectAfterLogin();
        return;
      }

      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInError) {
        setError(signInError.message);
        return;
      }

      // If the account has a verified MFA factor, the password-only session is
      // AAL1. Require the authenticator code here before entering the app.
      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
        const { data: factors, error: factorsError } =
          await supabase.auth.mfa.listFactors();
        const factor =
          factors?.totp?.find((f) => f.status === "verified") ??
          factors?.all?.find(
            (f) => f.factor_type === "totp" && f.status === "verified",
          );
        if (factorsError || !factor) {
          setError(
            "Two-factor verification is required, but no authenticator factor could be loaded. Try again or contact support.",
          );
          return;
        }
        setMfaFactorId(factor.id);
        setMfaCode("");
        setMessage("Enter the 6-digit code from your authenticator app.");
        return;
      }

      await redirectAfterLogin();
    } catch {
      setError("Unable to reach the authentication service. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="coax-hero-backdrop relative min-h-screen overflow-hidden">
      <div aria-hidden="true" className="coax-hero-media" />
      <div aria-hidden="true" className="coax-hero-veil" />
      <div className="relative z-10 flex min-h-screen flex-col">
        <AppHeader />

        <main className="flex flex-1 items-center justify-center px-4 pt-24 pb-12 sm:px-6">
          <div className="animate-coax-fade-up grid w-full max-w-[780px] overflow-hidden rounded-3xl border border-white/75 bg-white/55 backdrop-blur-xl shadow-[0_28px_68px_-22px_rgba(12,34,30,0.3)] md:grid-cols-[minmax(0,0.88fr)_minmax(0,1.12fr)]">
            {/* Minimal Deep Forest Pine Brand Panel */}
            <div className="hidden flex-col items-center justify-center bg-gradient-to-br from-[#123530] via-[#153e38] to-[#0b221e] p-10 text-[#f8f7f3] md:flex">
              <CoaxLogo variant="light" size="hero" priority className="h-auto w-full max-w-[14rem]" />
            </div>

            {/* Ultra-minimal Sign In / Forgot Password Form */}
            <div className="flex flex-col justify-center bg-white/72 p-7 sm:p-9">
              <div className="mb-6">
                <h1 className="font-display text-balance text-2xl font-semibold tracking-[-0.02em] text-coax-text">
                  {mfaFactorId
                    ? "Two-factor verification"
                    : mode === "login"
                      ? "Sign in"
                      : "Reset password"}
                </h1>
                <p className="mt-1 font-sans text-xs text-coax-muted">
                  {mfaFactorId
                    ? "Enter the 6-digit code from your authenticator app to finish signing in."
                    : mode === "login"
                      ? "Enter your email and password to continue."
                      : "Enter your email and we will send a reset link."}
                </p>
              </div>

              {error && (
                <div className="mb-4">
                  <Alert tone="danger">{error}</Alert>
                </div>
              )}
              {message && (
                <div className="mb-4">
                  <Alert tone="success">{message}</Alert>
                </div>
              )}

              <form className="space-y-4" onSubmit={handleSubmit}>
                {mfaFactorId ? (
                  <>
                    <Input
                      id="login-mfa-code"
                      label="Authenticator code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      required
                      value={mfaCode}
                      onChange={(e) => setMfaCode(e.target.value)}
                      placeholder="123456"
                      className="font-mono tabular-nums tracking-[0.12em]"
                    />
                    <Button type="submit" className="w-full" loading={busy}>
                      {busy ? "Please wait…" : "Verify code"}
                    </Button>
                    <button
                      type="button"
                      onClick={() => {
                        setMfaFactorId(null);
                        setMfaCode("");
                        setMessage(null);
                        setError(null);
                      }}
                      className="inline-flex min-h-11 w-full items-center justify-center rounded-md font-sans text-xs font-medium text-coax-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary focus-visible:ring-offset-2 sm:min-h-8"
                    >
                      Back to sign in
                    </button>
                  </>
                ) : (
                  <>
                    <Input
                      id="login-email"
                      label="Email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@clinic.com"
                    />

                    {mode === "login" && (
                      <Input
                        id="login-password"
                        label="Password"
                        type="password"
                        autoComplete="current-password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                      />
                    )}

                    <Button type="submit" className="w-full" loading={busy}>
                      {busy
                        ? "Please wait…"
                        : mode === "login"
                          ? "Sign in"
                          : "Send reset link"}
                    </Button>
                  </>
                )}
              </form>

              {!mfaFactorId && (
              <div className="mt-4 flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setMode((prev) => (prev === "login" ? "reset" : "login"));
                    setError(null);
                    setMessage(null);
                  }}
                  className="inline-flex min-h-11 cursor-pointer items-center rounded-md px-1 font-sans text-xs font-medium text-coax-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary focus-visible:ring-offset-2 sm:min-h-8"
                >
                  {mode === "login" ? "Forgot password?" : "Back to sign in"}
                </button>
              </div>
              )}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
