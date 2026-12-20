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
import { Alert, Card, StatusBadge } from "@/components/ui/Primitives";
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
  status: string;
  trial_ends_at: string | null;
}

export default function OwnerOnboardingPage() {
  const router = useRouter();
  const [nextPath, setNextPath] = React.useState<string>("/");
  const [authMode, setAuthMode] = React.useState<AuthMode>("register");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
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
      setClinics((prev) => [
        ...prev,
        {
          id: `clinic-${Date.now()}`,
          slug: parsedSlug.data,
          name: clinicName.trim(),
          timezone,
          status: "active",
        },
      ]);
      setClinicName("");
      setSlug("");
      setSuccess(
        `Clinic "${clinicName.trim()}" staged in UI preview. Sign in above to persist to Supabase.`,
      );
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
      <main className="animate-coax-fade-up mx-auto max-w-4xl space-y-6 px-4 py-10 sm:px-6 sm:py-12">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-[-0.02em] text-coax-text sm:text-3xl">
            Clinic Owner &amp; Manager Portal
          </h1>
          <p className="mt-1 text-sm text-coax-muted">
            Separate owner/manager onboarding for subscription selection and
            multi-clinic registration (max {MAX_CLINICS_PER_ACCOUNT} clinics).
          </p>
        </div>

        <div className="grid gap-6 md:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] md:items-start">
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
                    <div>
                      <p className="text-sm font-medium text-coax-text">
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
                <div className="mb-4 flex gap-2">
                  {(["register", "login", "reset"] as const).map((mode) => (
                    <Button
                      key={mode}
                      size="sm"
                      variant={authMode === mode ? "primary" : "outline"}
                      onClick={() => {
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
              busy={busy}
              onStartTrial={handleStartTrial}
              onStartPaidCheckout={handleStartPaidCheckout}
              onUpgradeClinicSize={handleUpgradeClinicSize}
            />
            {!authUser && (
              <p className="mt-3 text-xs text-coax-subtle">
                Sign in or create an owner account in Step 1 to activate a trial
                or start a paid subscription.
              </p>
            )}
          </Card>
        </div>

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

          <div className="mb-6 grid gap-3 sm:grid-cols-2">
            {clinics.map((clinic) => (
              <div
                key={clinic.id}
                className="flex items-center justify-between rounded-lg border border-coax-border p-4"
              >
                <div>
                  <p className="text-sm font-semibold text-coax-text">
                    {clinic.name}
                  </p>
                  <p className="text-xs text-coax-subtle">
                    {clinic.slug}.coax.com · {clinic.timezone}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <StatusBadge label={clinic.status} tone="success" />
                  <Link
                    href={`/site/${clinic.slug}/admin/verification`}
                    className="inline-flex min-h-11 items-center whitespace-nowrap rounded-md border border-coax-border-input bg-coax-surface px-3 py-1.5 text-xs font-medium text-coax-text hover:bg-coax-bg sm:min-h-0"
                  >
                    Verification
                  </Link>
                  <Link
                    href={`/site/${clinic.slug}/admin`}
                    className="inline-flex min-h-11 items-center whitespace-nowrap rounded-md bg-coax-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-coax-primary-hover sm:min-h-0"
                  >
                    Open admin
                  </Link>
                </div>
              </div>
            ))}
          </div>

          <form
            onSubmit={handleRegisterClinic}
            className="grid gap-4 border-t border-coax-border pt-5 sm:grid-cols-3"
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
            <div className="sm:col-span-3">
              <Button
                type="submit"
                disabled={busy || clinics.length >= MAX_CLINICS_PER_ACCOUNT}
              >
                Register Clinic
              </Button>
            </div>
          </form>
        </Card>
      </main>
    </div>
  );
}
