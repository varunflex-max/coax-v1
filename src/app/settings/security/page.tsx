"use client";

import * as React from "react";
import Link from "next/link";
import {
  StepUpDialog,
  isStepUpRequiredResponse,
} from "@/components/auth/StepUpDialog";
import { AppHeader } from "@/components/shell/AppHeader";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormControls";
import { Alert, Card, StatusBadge } from "@/components/ui/Primitives";

interface MfaFactor {
  id: string;
  factorType: string;
  friendlyName: string | null;
  status: string;
}

interface MfaStatus {
  factors: MfaFactor[];
  assurance: {
    currentLevel: string;
    nextLevel: string;
    mfaChallengeRequired: boolean;
  };
  stepUpValid: boolean;
}

interface EnrollSetup {
  factorId: string;
  qrCode: string;
  secret: string;
  uri: string;
}

export default function AccountSecurityPage() {
  const [status, setStatus] = React.useState<MfaStatus | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [signedOut, setSignedOut] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [setup, setSetup] = React.useState<EnrollSetup | null>(null);
  const [code, setCode] = React.useState("");
  const [verifyFactorId, setVerifyFactorId] = React.useState<string | null>(
    null,
  );
  const [verifyCode, setVerifyCode] = React.useState("");
  const [stepUpOpen, setStepUpOpen] = React.useState(false);
  const [pendingUnenrollFactor, setPendingUnenrollFactor] =
    React.useState<string | null>(null);
  const [stepUpRetry, setStepUpRetry] = React.useState<(() => void) | null>(
    null,
  );

  const loadStatus = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/mfa", { cache: "no-store" });
      if (res.status === 401) {
        setSignedOut(true);
        return;
      }
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setError(json?.error?.message ?? "Unable to load security settings.");
        return;
      }
      setSignedOut(false);
      setStatus(json.data as MfaStatus);
    } catch {
      setError("Network error while loading security settings.");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  async function handleEnroll() {
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch("/api/auth/mfa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "enroll",
          friendlyName: "COAX authenticator",
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        if (isStepUpRequiredResponse(res.status, json)) {
          setStepUpRetry(() => () => {
            void handleEnroll();
          });
          setStepUpOpen(true);
          return;
        }
        setError(json?.error?.message ?? "Unable to start MFA enrollment.");
        return;
      }
      setSetup(json.data as EnrollSetup);
      setCode("");
    } catch {
      setError("Network error while starting MFA enrollment.");
    } finally {
      setBusy(false);
    }
  }

  async function verifyFactor(factorId: string, enteredCode: string) {
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch("/api/auth/mfa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "verify",
          factorId,
          code: enteredCode,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        if (isStepUpRequiredResponse(res.status, json)) {
          setStepUpRetry(() => () => {
            void verifyFactor(factorId, enteredCode);
          });
          setStepUpOpen(true);
          return;
        }
        setError(json?.error?.message ?? "Invalid authenticator code.");
        return;
      }
      setSetup(null);
      setCode("");
      setVerifyFactorId(null);
      setVerifyCode("");
      setMessage(
        "Multi-factor authentication verified. This session is now at AAL2.",
      );
      await loadStatus();
    } catch {
      setError("Network error while verifying the authenticator code.");
    } finally {
      setBusy(false);
    }
  }

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    if (!setup) return;
    await verifyFactor(setup.factorId, code.trim());
  }

  async function handleUnenroll(factorId: string) {
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch("/api/auth/mfa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "unenroll", factorId }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setError(json?.error?.message ?? "Unable to remove MFA factor.");
        return;
      }
      setMessage("Authenticator removed.");
      await loadStatus();
    } catch {
      setError("Network error while removing MFA factor.");
    } finally {
      setBusy(false);
    }
  }

  const hasVerifiedFactor = Boolean(
    status?.factors.some((f) => f.status === "verified"),
  );

  return (
    <div className="coax-page-backdrop min-h-screen">
      <AppHeader />
      <main className="animate-coax-fade-up mx-auto max-w-3xl space-y-6 px-4 pt-24 pb-12 sm:px-6 sm:pt-28 sm:pb-14">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-coax-primary">
            Security &amp; MFA
          </p>
          <h1 className="font-display mt-1 text-3xl font-medium tracking-[-0.025em] text-coax-text sm:text-4xl">
            Account security
          </h1>
          <p className="mt-1.5 text-sm text-coax-muted">
            Manage multi-factor authentication (MFA) and sensitive-action
            verification for your COAX account.
          </p>
        </div>

        {error && (
          <Alert tone="danger">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{error}</span>
              <Button size="sm" variant="outline" onClick={() => void loadStatus()}>
                Retry
              </Button>
            </div>
          </Alert>
        )}
        {message && <Alert tone="success">{message}</Alert>}

        {signedOut ? (
          <Card title="Sign in required">
            <p className="text-sm text-coax-muted">
              Sign in to manage your security settings.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link
                href="/login"
                className="coax-glass-btn inline-flex h-11 items-center rounded-full bg-coax-primary px-5 text-sm font-medium text-white hover:bg-coax-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary focus-visible:ring-offset-2"
              >
                Sign in
              </Link>
              <Link
                href="/onboarding/staff"
                className="coax-glass-btn coax-glass-control inline-flex h-11 items-center rounded-full border border-white/80 px-5 text-sm font-medium text-coax-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary focus-visible:ring-offset-2"
              >
                Staff sign in
              </Link>
            </div>
          </Card>
        ) : loading && !status ? (
          <div role="status" aria-live="polite" className="space-y-4">
            <div className="coax-skeleton h-28 w-full rounded-2xl" />
            <div className="coax-skeleton h-40 w-full rounded-2xl" />
            <span className="sr-only">Loading security settings…</span>
          </div>
        ) : (
          <>
            <Card
              title="Session verification status"
              actions={
                <StatusBadge
                  label={
                    status?.assurance.currentLevel === "aal2"
                      ? "AAL2 (MFA verified)"
                      : status?.stepUpValid
                        ? "Step-up valid"
                        : "Standard (AAL1)"
                  }
                  tone={
                    status?.assurance.currentLevel === "aal2" ||
                    status?.stepUpValid
                      ? "success"
                      : "warning"
                  }
                />
              }
            >
              <p className="text-sm text-coax-muted">
                Sensitive actions (clinic data export, staff access codes,
                Platform Admin suspension/verification decisions) require an
                AAL2 session or a recent password verification (valid for 10
                minutes).
              </p>
              <div className="mt-4">
                <Button
                  variant="outline"
                  onClick={() => setStepUpOpen(true)}
                  disabled={busy}
                >
                  Verify password for sensitive actions
                </Button>
              </div>
            </Card>

            <Card title="Authenticator app (TOTP)">
              {!status || status.factors.length === 0 ? (
                <p className="text-sm text-coax-muted">
                  No authenticator is enrolled. Enrolling one adds a second
                  factor at sign-in and is strongly recommended for Clinic
                  Owners and Platform Administrators.
                </p>
              ) : (
                <ul className="divide-y divide-coax-border">
                  {status.factors.map((factor) => (
                    <li
                      key={factor.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-3"
                    >
                      <div>
                        <p className="text-sm font-medium text-coax-text">
                          {factor.friendlyName || "Authenticator app"}
                        </p>
                        <p className="text-xs text-coax-subtle">
                          {factor.factorType.toUpperCase()} · {factor.status}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge
                          label={factor.status}
                          tone={
                            factor.status === "verified" ? "success" : "warning"
                          }
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          className="border-coax-danger-border text-coax-danger hover:border-coax-danger hover:bg-coax-danger-bg"
                          disabled={busy}
                          onClick={() => {
                            setPendingUnenrollFactor(factor.id);
                            setStepUpOpen(true);
                          }}
                        >
                          Remove
                        </Button>
                      </div>
                      {factor.status === "verified" &&
                        status.assurance.currentLevel !== "aal2" && (
                          <form
                            className="mt-2 flex w-full flex-wrap items-end gap-2"
                            onSubmit={(e) => {
                              e.preventDefault();
                              void verifyFactor(factor.id, verifyCode.trim());
                            }}
                          >
                            <div className="w-40">
                              <Input
                                id={`mfa-verify-${factor.id}`}
                                label="Authenticator code"
                                inputMode="numeric"
                                autoComplete="one-time-code"
                                value={
                                  verifyFactorId === factor.id
                                    ? verifyCode
                                    : ""
                                }
                                onChange={(e) => {
                                  setVerifyFactorId(factor.id);
                                  setVerifyCode(e.target.value);
                                }}
                                placeholder="123456"
                              />
                            </div>
                            <Button
                              size="sm"
                              type="submit"
                              disabled={
                                busy ||
                                verifyFactorId !== factor.id ||
                                verifyCode.trim().length < 6
                              }
                            >
                              Verify session
                            </Button>
                          </form>
                        )}
                    </li>
                  ))}
                </ul>
              )}

              {!hasVerifiedFactor && !setup && (
                <div className="mt-4">
                  <Button onClick={() => void handleEnroll()} disabled={busy}>
                    {busy ? "Starting…" : "Set up authenticator app"}
                  </Button>
                </div>
              )}

              {setup && (
                <div className="mt-5 space-y-4 rounded-2xl border border-coax-border bg-coax-bg/60 p-5">
                  <p className="text-sm text-coax-text">
                    Scan this QR code with your authenticator app, or enter the
                    setup key manually, then enter the 6-digit code below.
                  </p>
                  {/* qrCode is an SVG data URL generated by Supabase Auth. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={setup.qrCode}
                    alt="Authenticator enrollment QR code"
                    className="h-44 w-44 rounded-md bg-white p-2"
                  />
                  <p className="break-all text-xs text-coax-muted">
                    Setup key: <code>{setup.secret}</code>
                  </p>
                  <form onSubmit={handleVerify} className="flex flex-wrap items-end gap-3">
                    <div className="w-40">
                      <Input
                        id="mfa-code"
                        label="6-digit code"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        required
                        value={code}
                        onChange={(e) => setCode(e.target.value)}
                        placeholder="123456"
                      />
                    </div>
                    <Button type="submit" disabled={busy}>
                      {busy ? "Verifying…" : "Verify & enable"}
                    </Button>
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() => setSetup(null)}
                    >
                      Cancel
                    </Button>
                  </form>
                </div>
              )}
            </Card>
          </>
        )}
      </main>

      <StepUpDialog
        open={stepUpOpen}
        title="Verify your account password"
        description="Enter your password to enable sensitive-action verification for the next 10 minutes."
        onCancel={() => {
          setStepUpOpen(false);
          setPendingUnenrollFactor(null);
          setStepUpRetry(null);
        }}
        onVerified={() => {
          const factorId = pendingUnenrollFactor;
          const retry = stepUpRetry;
          setStepUpOpen(false);
          setPendingUnenrollFactor(null);
          setStepUpRetry(null);
          if (retry) {
            retry();
          } else if (factorId) {
            void handleUnenroll(factorId);
          } else {
            void loadStatus();
          }
        }}
      />
    </div>
  );
}
