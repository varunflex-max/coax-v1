"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SubscriptionOptions } from "@/components/billing/SubscriptionOptions";
import { AppHeader } from "@/components/shell/AppHeader";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/FormControls";
import { Alert, Card, StatusBadge } from "@/components/ui/Primitives";
import { sanitizeAuthRedirectPath } from "@/lib/auth/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { clinicSlugSchema } from "@/lib/validation/common";
import { MAX_CLINICS_PER_ACCOUNT } from "@/modules/contracts";
import { DEMO_CLINICS } from "@/modules/fixtures";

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
  const [authUser, setAuthUser] = React.useState<{ id: string; email: string } | null>(null);
  const [subscription, setSubscription] = React.useState<OwnerSubscription | null>(null);
  const [clinics, setClinics] = React.useState<OwnerClinicRow[]>(DEMO_CLINICS);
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
      // Keep preview fallback if API is unreachable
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
            redirectTo: `${window.location.origin}/api/auth/callback?next=/onboarding/owner`,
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
    setClinics(DEMO_CLINICS);
    setAuthMessage("Signed out.");
  }

  async function handleStartTrial() {
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      const res = await fetch("/api/onboarding/owner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "start_trial" }),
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
    setBusy(true);
    try {
      const res = await fetch("/api/onboarding/owner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_checkout",
          planType,
          clinicLimit,
        }),
      });
      const json = await res.json();
      if (!json.ok) {
        setError(json.error?.message ?? "Could not start paid checkout.");
        return;
      }
      setSuccess(
        `Checkout order ${json.data.orderId} created for ${clinicLimit} clinic(s) ($${json.data.amountUsd} USD). Complete payment to activate.`,
      );
    } catch {
      setError("Network error while starting checkout. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleUpgradeClinicSize(requestedClinicLimit: number) {
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      const res = await fetch("/api/onboarding/owner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "upgrade_tier",
          requestedClinicLimit,
        }),
      });
      const json = await res.json();
      if (!json.ok) {
        setError(json.error?.message ?? "Could not start tier upgrade.");
        return;
      }
      setSuccess(
        `Upgrade order ${json.data.orderId} created for ${requestedClinicLimit} clinics ($${json.data.differenceUsd} USD difference).`,
      );
    } catch {
      setError("Network error while upgrading clinic size tier.");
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
      setError(parsedSlug.error.errors[0]?.message ?? "Invalid clinic slug.");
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

    setBusy(true);
    try {
      // Auto-start 7-day trial if owner has no subscription yet
      if (!subscription) {
        const trialRes = await fetch("/api/onboarding/owner", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "start_trial" }),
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
    <div className="min-h-screen bg-slate-50">
      <AppHeader />
      <main className="mx-auto max-w-4xl space-y-6 px-6 py-10">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Clinic Owner &amp; Manager Portal
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Separate owner/manager onboarding for subscription selection and
            multi-clinic registration (max {MAX_CLINICS_PER_ACCOUNT} clinics).
          </p>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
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
              <div className="space-y-3 rounded-lg border border-teal-200 bg-teal-50 p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-medium text-teal-800">
                      Signed in as
                    </p>
                    <p className="text-sm font-semibold text-slate-900">
                      {authUser.email}
                    </p>
                  </div>
                  <StatusBadge label="Authenticated" tone="success" />
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleSignOut}
                  disabled={busy}
                >
                  Sign Out
                </Button>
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
            <SubscriptionOptions
              subscription={subscription}
              canAct={Boolean(authUser)}
              busy={busy}
              onStartTrial={handleStartTrial}
              onStartPaidCheckout={handleStartPaidCheckout}
              onUpgradeClinicSize={handleUpgradeClinicSize}
            />
            {!authUser && (
              <p className="mt-3 text-xs text-slate-500">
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
                className="flex items-center justify-between rounded-lg border border-slate-200 p-4"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {clinic.name}
                  </p>
                  <p className="text-xs text-slate-500">
                    {clinic.slug}.coax.com · {clinic.timezone}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge label={clinic.status} tone="success" />
                  <Link
                    href={`/site/${clinic.slug}/admin`}
                    className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800"
                  >
                    Open Admin
                  </Link>
                </div>
              </div>
            ))}
          </div>

          <form
            onSubmit={handleRegisterClinic}
            className="grid gap-4 border-t border-slate-200 pt-5 sm:grid-cols-3"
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
