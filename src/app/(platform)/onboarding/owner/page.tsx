"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SubscriptionOptions } from "@/components/billing/SubscriptionOptions";
import {
  startPaidSubscriptionFlow,
  upgradeClinicTierFlow,
} from "@/components/billing/checkout-flow";
import { LegalAcceptanceCheckbox } from "@/components/legal/LegalAcceptanceCheckbox";
import { AppHeader } from "@/components/shell/AppHeader";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/FormControls";
import { Alert, Card, EmptyState, StatusBadge } from "@/components/ui/Primitives";
import { sanitizeAuthRedirectPath } from "@/lib/auth/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { clinicSlugSchema } from "@/lib/validation/common";
import { MAX_CLINICS_PER_ACCOUNT } from "@/modules/contracts";

type AuthMode = "register" | "login" | "reset";

interface OwnerClinicRow {
  id: string;
  slug: string;
  name: string;
  timezone: string;
  status: string;
}

interface OwnerSubscription {
  id: string;
  plan_type: string;
  clinic_limit: number;
  pending_clinic_limit?: number | null;
  status: string;
  trial_ends_at: string | null;
  current_period_end?: string | null;
  cancel_at_period_end?: boolean | null;
  lockReason?: string | null;
}

export default function OwnerOnboardingPage() {
  const router = useRouter();
  const [nextPath, setNextPath] = React.useState<string>("/");
  const [authMode, setAuthMode] = React.useState<AuthMode>("register");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [authUser, setAuthUser] = React.useState<{
    id: string;
    email: string;
    emailConfirmed?: boolean;
  } | null>(null);
  const [termsAccepted, setTermsAccepted] = React.useState(false);
  const [subscription, setSubscription] = React.useState<OwnerSubscription | null>(null);
  const [clinics, setClinics] = React.useState<OwnerClinicRow[]>([]);
  const [clinicName, setClinicName] = React.useState("");
  const [slug, setSlug] = React.useState("");
  const [timezone, setTimezone] = React.useState("America/New_York");
  const [authMessage, setAuthMessage] = React.useState<string | null>(null);
  const [authError, setAuthError] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [step, setStep] = React.useState<1 | 2 | 3>(1);

  const loadOwnerState = React.useCallback(async () => {
    try {
      const res = await fetch("/api/onboarding/owner", { cache: "no-store" });
      const json = await res.json();
      if (json?.ok && json.data?.authenticated) {
        setAuthUser(json.data.user);
        setSubscription(json.data.subscription ?? null);
        setClinics(json.data.clinics ?? []);
      }
    } catch {
      // Leave clinic list empty; never present synthetic clinics as real.
    }
  }, []);

  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const safeNext = sanitizeAuthRedirectPath(params.get("next"));
    setNextPath(safeNext);
    if (params.get("authError") === "callback_failed") {
      setAuthError("Email verification or sign-in link failed or expired. Please try again.");
    }
    void loadOwnerState();
  }, [loadOwnerState]);

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setAuthMessage(null);
    setBusy(true);

    try {
      const supabase = createSupabaseBrowserClient();
      if (authMode === "register") {
        // Match the advertised policy (and the staff onboarding flow). The
        // authoritative minimum is still Supabase Auth's configured password
        // policy; this check keeps the two onboarding flows consistent.
        if (password.length < 8) {
          setAuthError("Password must be at least 8 characters.");
          return;
        }
        if (password !== confirmPassword) {
          setAuthError("Passwords do not match.");
          return;
        }
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/api/auth/callback?next=/onboarding/owner`,
          },
        });
        if (signUpErr) {
          setAuthError(signUpErr.message);
          return;
        }
        if (data.session) {
          setAuthMessage("Owner account created and signed in.");
          await loadOwnerState();
          if (nextPath !== "/") {
            router.push(nextPath);
          }
        } else {
          setAuthMessage(
            "Verification email sent. Please check your inbox and click the link to sign in.",
          );
        }
      } else if (authMode === "login") {
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (signInErr) {
          setAuthError(signInErr.message);
          return;
        }
        setAuthMessage("Signed in successfully.");
        await loadOwnerState();
        if (nextPath !== "/") {
          router.push(nextPath);
        }
      } else {
        const { error: resetErr } = await supabase.auth.resetPasswordForEmail(
          email,
          {
            redirectTo: `${window.location.origin}/api/auth/callback?next=/reset-password`,
          },
        );
        if (resetErr) {
          setAuthError(resetErr.message);
          return;
        }
        setAuthMessage("Password reset email sent. Check your inbox.");
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSignOut() {
    const supabase = createSupabaseBrowserClient();
    await supabase.auth.signOut();
    setAuthUser(null);
    setSubscription(null);
    setClinics([]);
    setAuthMessage("Signed out.");
  }

  async function handleResendVerification() {
    setAuthError(null);
    setAuthMessage(null);
    setBusy(true);
    try {
      const res = await fetch("/api/auth/resend-verification", {
        method: "POST",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setAuthError(
          json?.error?.message ?? "Unable to resend verification email.",
        );
        return;
      }
      setAuthMessage(
        "Verification email sent. Open the link in your inbox, then reload this page.",
      );
    } catch {
      setAuthError("Network error while resending verification email.");
    } finally {
      setBusy(false);
    }
  }

  function ensureTermsAccepted(): boolean {
    if (!termsAccepted) {
      setError(
        "Please accept the Terms of Service and Privacy Notice before continuing.",
      );
      return false;
    }
    return true;
  }

  async function handleStartTrial() {
    setError(null);
    setSuccess(null);
    if (!ensureTermsAccepted()) return;
    setBusy(true);
    try {
      const res = await fetch("/api/onboarding/owner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "start_trial", acceptTerms: true }),
      });
      const json = await res.json();
      if (!json.ok) {
        setError(json.error?.message ?? "Could not start 7-day trial.");
        return;
      }
      setSubscription(json.data);
      setSuccess("7-day free trial activated on your account.");
    } catch {
      setError("Network error while activating trial. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleStartPaidCheckout(
    planType: "monthly" | "six_month",
    clinicLimit: number,
  ) {
    setError(null);
    setSuccess(null);
    if (!ensureTermsAccepted()) return;
    setBusy(true);
    try {
      const activated = await startPaidSubscriptionFlow(
        planType,
        clinicLimit,
        authUser?.email ?? undefined,
        { acceptTerms: true },
      );
      setSubscription({
        id: activated.id,
        plan_type: activated.plan_type,
        clinic_limit: activated.clinic_limit,
        status: activated.status,
        trial_ends_at: null,
        current_period_end: activated.current_period_end ?? null,
      });
      setSuccess(
        `Payment received. Your ${activated.plan_type === "six_month" ? "6-month" : "1-month"} plan is active for ${activated.clinic_limit} clinic${activated.clinic_limit > 1 ? "s" : ""}.`,
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not complete paid checkout.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleClearPendingUpgrade() {
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      const res = await fetch("/api/onboarding/owner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "clear_pending_upgrade" }),
      });
      const json = await res.json();
      if (!json?.ok) {
        setError(json?.error?.message ?? "Unable to cancel pending upgrade.");
        return;
      }
      setSubscription(json.data);
      setSuccess("Pending clinic tier upgrade cancelled.");
    } catch {
      setError("Unable to cancel pending upgrade.");
    } finally {
      setBusy(false);
    }
  }

  async function handleUpgradeClinicSize(requestedClinicLimit: number) {
    setError(null);
    setSuccess(null);
    if (!ensureTermsAccepted()) return;
    setBusy(true);
    try {
      const activated = await upgradeClinicTierFlow(
        requestedClinicLimit,
        authUser?.email ?? undefined,
        { acceptTerms: true },
      );
      setSubscription({
        id: activated.id,
        plan_type: activated.plan_type,
        clinic_limit: activated.clinic_limit,
        status: activated.status,
        trial_ends_at: null,
        current_period_end: activated.current_period_end ?? null,
      });
      setSuccess(
        `Payment received. Your plan now covers ${activated.clinic_limit} clinics.`,
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not complete tier upgrade.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleRegisterClinic(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (clinics.length >= MAX_CLINICS_PER_ACCOUNT) {
      setError(
        `Maximum of ${MAX_CLINICS_PER_ACCOUNT} clinics reached for this account in COAX V1.`,
      );
      return;
    }

    if (clinicName.trim().length < 3) {
      setError("Clinic name must be at least 3 characters.");
      return;
    }

    const parsedSlug = clinicSlugSchema.safeParse(slug);
    if (!parsedSlug.success) {
      setError(parsedSlug.error.issues[0]?.message ?? "Invalid clinic slug.");
      return;
    }

    if (clinics.some((c) => c.slug === parsedSlug.data)) {
      setError("That subdomain slug is already registered.");
      return;
    }

    if (!authUser) {
      setError("Sign in or create an account to register your clinic.");
      return;
    }

    if (!ensureTermsAccepted()) return;

    setBusy(true);
    try {
      // Auto-start 7-day trial if owner has no subscription yet
      if (!subscription) {
        const trialRes = await fetch("/api/onboarding/owner", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "start_trial", acceptTerms: true }),
        });
        const trialJson = await trialRes.json();
        if (!trialJson.ok) {
          setError(trialJson.error?.message ?? "Unable to activate trial.");
          return;
        }
        setSubscription(trialJson.data);
      }

      const res = await fetch("/api/onboarding/owner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: clinicName.trim(),
          slug: parsedSlug.data,
          timezone,
          acceptTerms: true,
        }),
      });
      const json = await res.json();
      if (!json.ok) {
        setError(json.error?.message ?? "Unable to register clinic.");
        return;
      }

      setClinicName("");
      setSlug("");
      setSuccess(`Clinic "${json.data.name}" registered in Supabase!`);
      await loadOwnerState();
    } catch {
      setError("Network error while registering clinic. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="coax-hero-backdrop min-h-screen">
      <AppHeader />
      <main className="animate-coax-fade-up mx-auto max-w-2xl space-y-6 px-4 pt-24 pb-12 sm:px-6 sm:pt-28">
        <div>
          <h1 className="text-h1 text-coax-text">
            Clinic Owner &amp; Manager Portal
          </h1>
          <p className="mt-1 text-body text-coax-muted">
            Separate owner/manager onboarding for subscription selection and
            multi-clinic registration (max {MAX_CLINICS_PER_ACCOUNT} clinics).
          </p>
        </div>

        {/* 3-Step Wizard Stepper */}
        <nav
          aria-label="Onboarding steps"
          className="grid grid-cols-3 gap-2 rounded-2xl border border-white/75 bg-white/55 p-1.5 backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]"
        >
          {(
            [
              { num: 1 as const, label: "Account" },
              { num: 2 as const, label: "Plan" },
              { num: 3 as const, label: "Clinics" },
            ]
          ).map((item) => {
            const active = step === item.num;
            const done =
              (item.num === 1 && Boolean(authUser)) ||
              (item.num === 2 && Boolean(subscription)) ||
              (item.num === 3 && clinics.length > 0);
            return (
              <button
                key={item.num}
                type="button"
                aria-current={active ? "step" : undefined}
                onClick={() => setStep(item.num)}
                className={`flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl px-3 text-caption font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary sm:min-h-10 ${
                  active
                    ? "bg-coax-primary text-white shadow-sm"
                    : "text-coax-muted hover:bg-white/70 hover:text-coax-text"
                }`}
              >
                <span className="truncate">{item.label}</span>
                {done && !active && (
                  <span
                    aria-hidden="true"
                    className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-coax-success-bg text-caption font-bold text-coax-success"
                  >
                    ✓
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Page 1: Owner / Manager Account */}
        {step === 1 && (
          <div className="animate-coax-fade-up space-y-4">
            <Card
              title="1. Owner / Manager Account"
              description="Supabase Auth account boundary"
            >
            {authError && (
              <div className="mb-3">
                <Alert tone="danger">{authError}</Alert>
              </div>
            )}
            {authMessage && (
              <div className="mb-3">
                <Alert tone="success">{authMessage}</Alert>
              </div>
            )}

            {authUser ? (
              <div className="space-y-3">
                <Alert
                  tone={
                    authUser.emailConfirmed === false ? "warning" : "success"
                  }
                  title="Signed in as"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="break-all text-sm font-medium text-coax-text">
                        {authUser.email}
                      </p>
                      <p className="text-xs">
                        {authUser.emailConfirmed === false
                          ? "Email not verified. Verify your email before starting a trial, paying, or registering a clinic."
                          : "Email verified."}
                      </p>
                    </div>
                    <StatusBadge
                      label={
                        authUser.emailConfirmed === false
                          ? "Unverified"
                          : "Verified"
                      }
                      tone={
                        authUser.emailConfirmed === false
                          ? "warning"
                          : "success"
                      }
                    />
                  </div>
                </Alert>
                <div className="flex flex-wrap gap-2">
                  {authUser.emailConfirmed === false && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={handleResendVerification}
                      disabled={busy}
                    >
                      Resend verification email
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleSignOut}
                    disabled={busy}
                  >
                    Sign Out
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <div className="mb-4 flex flex-wrap gap-2">
                  {(["register", "login", "reset"] as const).map((mode) => (
                    <Button
                      key={mode}
                      size="sm"
                      variant={authMode === mode ? "primary" : "outline"}
                      onClick={() => {
                        if (mode === "login") {
                          router.push(
                            nextPath && nextPath !== "/"
                              ? `/login?next=${encodeURIComponent(nextPath)}`
                              : "/login",
                          );
                          return;
                        }
                        setAuthMode(mode);
                        setAuthError(null);
                        setAuthMessage(null);
                      }}
                    >
                      {mode === "register"
                        ? "Register"
                        : mode === "login"
                          ? "Log In"
                          : "Reset Password"}
                    </Button>
                  ))}
                </div>
                <form className="space-y-3" onSubmit={handleAuthSubmit}>
                  <Input
                    id="owner-email"
                    label="Work Email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="owner@clinic.com"
                  />
                  {authMode !== "reset" && (
                    <Input
                      id="owner-password"
                      label="Password"
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 8 characters"
                    />
                  )}
                  {authMode === "register" && (
                    <Input
                      id="owner-confirm-password"
                      label="Confirm Password"
                      type="password"
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter your password"
                    />
                  )}
                  <Button type="submit" className="w-full" disabled={busy}>
                    {authMode === "register"
                      ? "Create Owner Account"
                      : authMode === "login"
                        ? "Sign In"
                        : "Send Reset Email"}
                  </Button>
                </form>
              </>
            )}
            </Card>
            <div className="flex justify-end">
              <Button onClick={() => setStep(2)}>
                Next: Choose Plan →
              </Button>
            </div>
          </div>
        )}

        {/* Page 2: Choose Trial or Paid Subscription */}
        {step === 2 && (
          <div className="animate-coax-fade-up space-y-4">
            {error && (
              <div className="mb-4">
                <Alert tone="danger">{error}</Alert>
              </div>
            )}
            {success && (
              <div className="mb-4">
                <Alert tone="success">{success}</Alert>
              </div>
            )}
            <Card
              title="2. Choose Trial or Paid Subscription (USD)"
              description="Start a 7-day free trial or configure a paid clinic-size program (1–5 clinics)"
            >
            <div className="mb-4 rounded-lg border border-coax-border bg-coax-bg p-3">
              <LegalAcceptanceCheckbox
                id="owner-legal-accept"
                checked={termsAccepted}
                onChange={setTermsAccepted}
              />
            </div>
            <SubscriptionOptions
              subscription={subscription}
              canAct={Boolean(authUser)}
              termsAccepted={termsAccepted}
              busy={busy}
              onStartTrial={handleStartTrial}
              onStartPaidCheckout={handleStartPaidCheckout}
              onUpgradeClinicSize={handleUpgradeClinicSize}
              onClearPendingUpgrade={handleClearPendingUpgrade}
            />
            {!authUser && (
              <div className="mt-3 rounded-xl border border-coax-warning-border bg-coax-warning-bg px-3.5 py-2.5 text-xs text-coax-warning">
                Sign in or verify your email in the <strong>Account</strong> step to unlock trial activation and Razorpay payment.
              </div>
            )}
            {authUser && authUser.emailConfirmed === false && (
              <div className="mt-3 rounded-xl border border-coax-warning-border bg-coax-warning-bg px-3.5 py-2.5 text-xs text-coax-warning">
                Verify your email address first before starting a trial or payment.
              </div>
            )}
            {authUser && !termsAccepted && (
              <div className="mt-3 rounded-xl border border-coax-info-border bg-coax-info-bg px-3.5 py-2.5 text-xs text-coax-info">
                Check the Terms &amp; Privacy box above to enable the trial and payment buttons.
              </div>
            )}
            </Card>
            <div className="flex items-center justify-between gap-3">
              <Button variant="outline" onClick={() => setStep(1)}>
                ← Back: Account
              </Button>
              <Button onClick={() => setStep(3)}>
                Next: Register Clinic →
              </Button>
            </div>
          </div>
        )}

        {/* Page 3: Register & Manage Clinics */}
        {step === 3 && (
          <div className="animate-coax-fade-up space-y-4">
            <Card
              title="3. Register & Manage Clinics"
              description={`Registered clinics: ${clinics.length} of ${MAX_CLINICS_PER_ACCOUNT}`}
            >
          {error && (
            <div className="mb-4">
              <Alert tone="danger">{error}</Alert>
            </div>
          )}
          {success && (
            <div className="mb-4">
              <Alert tone="success">{success}</Alert>
            </div>
          )}

          {clinics.length === 0 ? (
            <div className="mb-6">
              <EmptyState
                title="No clinics registered yet"
                description="Register your first clinic below to launch its website and admin workspace."
              />
            </div>
          ) : (
            <div className="mb-6 grid gap-3 sm:grid-cols-2">
              {clinics.map((clinic) => (
                <div
                  key={clinic.id}
                  className="flex flex-col justify-between gap-4 rounded-2xl border border-coax-border/70 bg-white/85 p-4 shadow-2xs transition-[border-color,box-shadow] duration-200 hover:border-coax-primary/40 hover:shadow-sm"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-coax-text">
                        {clinic.name}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-coax-subtle">
                        {clinic.slug}.coax.com
                      </p>
                      <p className="mt-0.5 text-[11px] text-coax-muted">
                        {clinic.timezone}
                      </p>
                    </div>
                    <StatusBadge label={clinic.status} tone="success" />
                  </div>
                  <div className="flex flex-wrap items-center gap-2 border-t border-coax-border/30 pt-3">
                    <Link
                      href={`/site/${clinic.slug}/admin/verification`}
                      className="inline-flex min-h-11 flex-1 items-center justify-center whitespace-nowrap rounded-full border border-coax-border-input bg-coax-surface px-3 py-1.5 text-xs font-medium text-coax-text transition-colors hover:bg-coax-bg sm:min-h-8"
                    >
                      Verification
                    </Link>
                    <Link
                      href={`/site/${clinic.slug}/admin`}
                      className="inline-flex min-h-11 flex-1 items-center justify-center whitespace-nowrap rounded-full bg-coax-primary px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-coax-primary-hover sm:min-h-8"
                    >
                      Open admin
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}

          <form
            onSubmit={handleRegisterClinic}
            className="grid gap-4 border-t border-coax-border pt-5 sm:grid-cols-2 lg:grid-cols-3"
          >
            <Input
              id="clinic-name"
              label="New Clinic Name"
              value={clinicName}
              onChange={(e) => setClinicName(e.target.value)}
              placeholder="Perfect Smile Clinic"
            />
            <Input
              id="clinic-slug"
              label="Subdomain Slug"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="perfectsmile"
              hint="Becomes <slug>.coax.com"
            />
            <Select
              id="clinic-timezone"
              label="Clinic Timezone"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              options={[
                { value: "America/New_York", label: "America/New_York (EST)" },
                { value: "Europe/London", label: "Europe/London (GMT)" },
                { value: "Asia/Kolkata", label: "Asia/Kolkata (IST)" },
                { value: "Australia/Sydney", label: "Australia/Sydney (AEST)" },
              ]}
            />
            <div className="sm:col-span-2 lg:col-span-3">
              <Button
                type="submit"
                disabled={busy || clinics.length >= MAX_CLINICS_PER_ACCOUNT}
              >
                Register Clinic
              </Button>
            </div>
          </form>
            </Card>
            <div className="flex justify-start">
              <Button variant="outline" onClick={() => setStep(2)}>
                ← Back: Plan
              </Button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
