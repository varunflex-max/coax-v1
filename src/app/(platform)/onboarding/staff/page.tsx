"use client";

import * as React from "react";
import Link from "next/link";
import { AppHeader } from "@/components/shell/AppHeader";
import { LegalAcceptanceCheckbox } from "@/components/legal/LegalAcceptanceCheckbox";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormControls";
import { Alert, Card, StatusBadge } from "@/components/ui/Primitives";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

interface VerifiedInvite {
  clinicName: string;
  clinicSlug: string;
  boundRole: string;
}

export default function StaffOnboardingPage() {
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [authMode, setAuthMode] = React.useState<"signin" | "signup">("signin");
  const [codeInput, setCodeInput] = React.useState("");
  const [verified, setVerified] = React.useState<VerifiedInvite | null>(null);
  const [authUserEmail, setAuthUserEmail] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [joined, setJoined] = React.useState(false);
  const [acceptTerms, setAcceptTerms] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    try {
      const supabase = createSupabaseBrowserClient();
      supabase.auth
        .getUser()
        .then(({ data }) => {
          if (data.user?.email) {
            setAuthUserEmail(data.user.email);
            setEmail(data.user.email);
          }
        })
        .catch(() => {
          // Ignore network errors while pre-filling email from existing session.
        });
    } catch {
      // Supabase public env not configured
    }
  }, []);

  async function handleVerifyCode(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setVerified(null);
    setJoined(false);

    const normalized = codeInput.trim().toUpperCase();

    setBusy(true);
    try {
      const res = await fetch(
        `/api/onboarding/staff?code=${encodeURIComponent(normalized)}`,
      );
      const json = await res.json();
      if (!json.ok) {
        setError(
          json.error?.message ??
            "This registration code is invalid, expired, or already used. Ask your Clinic Owner or Manager for a new code.",
        );
        return;
      }
      setVerified({
        clinicName: json.data.clinicName,
        clinicSlug: json.data.clinicSlug ?? "",
        boundRole: json.data.boundRole,
      });
    } catch {
      setError(
        "This registration code is invalid, expired, or already used. Ask your Clinic Owner or Manager for a new code.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmJoin() {
    if (!verified) return;
    if (!acceptTerms) {
      setError(
        "Please accept the Terms of Service and Privacy Notice before joining.",
      );
      return;
    }

    setError(null);
    setBusy(true);
    try {
      if (!authUserEmail) {
        if (!password || password.length < 8) {
          setError(
            "Please enter a password (min 8 characters) to create or sign in to your staff account.",
          );
          return;
        }
        const supabase = createSupabaseBrowserClient();
        if (authMode === "signin") {
          const { error: signInErr } = await supabase.auth.signInWithPassword({
            email,
            password,
          });
          if (signInErr) {
            setError(signInErr.message);
            return;
          }
        } else {
          const { data: signUpData, error: signUpErr } =
            await supabase.auth.signUp({ email, password });
          if (signUpErr) {
            setError(signUpErr.message);
            return;
          }
          if (!signUpData.session) {
            setError(
              "Verification email sent. Confirm your email first, then click Confirm & Join Clinic.",
            );
            return;
          }
        }
        setAuthUserEmail(email);
      }

      const res = await fetch("/api/onboarding/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: codeInput.trim(), acceptTerms: true }),
      });
      const json = await res.json();
      if (!json.ok) {
        setError(json.error?.message ?? "Unable to redeem registration code.");
        return;
      }
      setJoined(true);
    } catch {
      setError("Network error while redeeming registration code. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="coax-hero-backdrop min-h-screen">
      <AppHeader />
      <main className="animate-coax-fade-up mx-auto max-w-xl space-y-6 px-4 pt-24 pb-12 sm:px-6 sm:pt-28">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-[-0.02em] text-coax-text sm:text-3xl">
            Clinic Staff Registration
          </h1>
          <p className="mt-1 text-sm text-coax-muted">
            Join an existing clinic using the single-use registration code
            issued by your Clinic Owner or Manager.
          </p>
        </div>

        <Card
          title="Enter Clinic Registration Code"
          description="Roles are bound to the code by your clinic administrator and cannot be self-elevated."
        >
          {error && (
            <div className="mb-4">
              <Alert tone="danger">{error}</Alert>
            </div>
          )}

          {joined && verified && (
            <div className="mb-4">
              <Alert tone="success" title={`Joined ${verified.clinicName}`}>
                <p>
                  Your membership is active with bound role:{" "}
                  <strong className="capitalize">{verified.boundRole}</strong>.
                </p>
                <Link
                  href={`/site/${verified.clinicSlug}/admin`}
                  className="mt-2 inline-flex min-h-11 items-center rounded-md font-semibold text-coax-primary underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary focus-visible:ring-offset-2 sm:min-h-0"
                >
                  Continue to Clinic Admin Portal →
                </Link>
              </Alert>
            </div>
          )}

          <form onSubmit={handleVerifyCode} className="space-y-4">
            <Input
              id="staff-email"
              label="Staff Email"
              type="email"
              required
              disabled={Boolean(authUserEmail)}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="dentist@example.com"
            />
            <Input
              id="staff-code"
              label="Registration Code"
              required
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value)}
              placeholder="Enter the code from your Clinic Owner or Manager"
            />
            <Button type="submit" variant="outline" className="w-full" disabled={busy}>
              Verify Registration Code
            </Button>
          </form>

          {verified && !joined && (
            <div className="mt-5 space-y-3 rounded-lg border border-coax-border bg-coax-primary-tint p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="min-w-0 break-words text-sm font-semibold text-coax-text">
                  {verified.clinicName}
                </p>
                <StatusBadge
                  label={`Bound Role: ${verified.boundRole}`}
                  tone="info"
                />
              </div>
              {!authUserEmail && (
                <div className="space-y-2">
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant={authMode === "signin" ? "primary" : "outline"}
                      aria-pressed={authMode === "signin"}
                      onClick={() => setAuthMode("signin")}
                    >
                      Sign In
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={authMode === "signup" ? "primary" : "outline"}
                      aria-pressed={authMode === "signup"}
                      onClick={() => setAuthMode("signup")}
                    >
                      Create Account
                    </Button>
                  </div>
                  <Input
                    id="staff-password"
                    label="Account Password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      authMode === "signin"
                        ? "Enter your account password"
                        : "Create a password (min 8 chars)"
                    }
                  />
                </div>
              )}
              <p className="text-xs text-coax-muted">
                Confirm to join this clinic with the assigned role.
              </p>
              <LegalAcceptanceCheckbox
                id="staff-accept-terms"
                checked={acceptTerms}
                onChange={setAcceptTerms}
              />
              <Button
                className="w-full"
                onClick={handleConfirmJoin}
                disabled={busy}
              >
                Confirm &amp; Join Clinic
              </Button>
            </div>
          )}
        </Card>
      </main>
    </div>
  );
}
