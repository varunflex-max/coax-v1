"use client";

import * as React from "react";
import Link from "next/link";
import { AppHeader } from "@/components/shell/AppHeader";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormControls";
import { Alert, Card, StatusBadge } from "@/components/ui/Primitives";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { DEMO_INVITE_CODES } from "@/modules/fixtures";

interface VerifiedInvite {
  clinicName: string;
  clinicSlug: string;
  boundRole: string;
  isDemo: boolean;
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
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    try {
      const supabase = createSupabaseBrowserClient();
      supabase.auth.getUser().then(({ data }) => {
        if (data.user?.email) {
          setAuthUserEmail(data.user.email);
          setEmail(data.user.email);
        }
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
    const demoMatch = DEMO_INVITE_CODES.find(
      (c) => c.codePreview === normalized && c.status === "unused",
    );

    if (demoMatch) {
      setVerified({
        clinicName: "Bright Smile Dental Clinic",
        clinicSlug: "brightsmile",
        boundRole: demoMatch.boundRole,
        isDemo: true,
      });
      return;
    }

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
        clinicSlug: json.data.clinicSlug || "brightsmile",
        boundRole: json.data.boundRole,
        isDemo: false,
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
    if (verified.isDemo) {
      setJoined(true);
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
        body: JSON.stringify({ code: codeInput.trim() }),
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
    <div className="min-h-screen bg-slate-50">
      <AppHeader />
      <main className="mx-auto max-w-xl space-y-6 px-6 py-10">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Clinic Staff Registration
          </h1>
          <p className="mt-1 text-sm text-slate-600">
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
                  className="mt-2 inline-block font-semibold text-teal-800 underline"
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
              placeholder="COAX-DENT-84F2"
              hint="Demo preview codes: COAX-DENT-84F2 or COAX-ASST-19K7"
            />
            <Button type="submit" variant="outline" className="w-full" disabled={busy}>
              Verify Registration Code
            </Button>
          </form>

          {verified && !joined && (
            <div className="mt-5 space-y-3 rounded-lg border border-teal-200 bg-teal-50 p-4">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-slate-900">
                  {verified.clinicName}
                </p>
                <StatusBadge
                  label={`Bound Role: ${verified.boundRole}`}
                  tone="info"
                />
              </div>
              {!verified.isDemo && !authUserEmail && (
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
              <p className="text-xs text-slate-600">
                {verified.isDemo
                  ? "Read-only verification preview. Confirm to join this clinic with the assigned role."
                  : "Confirm to join this clinic with the assigned role."}
              </p>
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
