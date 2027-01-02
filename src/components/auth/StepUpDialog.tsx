"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormControls";
import { Alert, Card } from "@/components/ui/Primitives";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

/**
 * Modal shown when a sensitive API call returns STEP_UP_REQUIRED (403). It
 * re-authenticates the user via POST /api/auth/step-up, which sets a
 * short-lived httpOnly signed cookie, then invokes onVerified so the caller
 * can retry the original action.
 *
 * Uses symmetric 240ms open / 180ms close transitions before DOM unmount.
 */
export function StepUpDialog({
  open,
  title = "Confirm sensitive action",
  description = "Re-enter your account password to confirm this action. Verification lasts 10 minutes on this device.",
  onCancel,
  onVerified,
}: {
  open: boolean;
  title?: string;
  description?: string;
  onCancel: () => void;
  onVerified: () => void;
}) {
  const [rendered, setRendered] = React.useState(open);
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [mfaRequired, setMfaRequired] = React.useState(false);
  const [mfaCode, setMfaCode] = React.useState("");
  const [mfaFactorId, setMfaFactorId] = React.useState<string | null>(null);
  const panelRef = React.useRef<HTMLDivElement>(null);
  const restoreFocusRef = React.useRef<HTMLElement | null>(null);
  const onCancelRef = React.useRef(onCancel);
  const busyRef = React.useRef(busy);

  React.useEffect(() => {
    onCancelRef.current = onCancel;
    busyRef.current = busy;
  });

  React.useEffect(() => {
    if (open) {
      setRendered(true);
      setError(null);
      setMfaRequired(false);
      setMfaFactorId(null);
      setMfaCode("");
      return;
    }
    if (!rendered) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) {
      setRendered(false);
      return;
    }

    const timer = window.setTimeout(() => setRendered(false), 180);
    return () => window.clearTimeout(timer);
  }, [open, rendered]);

  React.useEffect(() => {
    if (!open) return;

    restoreFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const focusTimer = window.setTimeout(() => {
      panelRef.current?.querySelector<HTMLInputElement>("input")?.focus();
    }, 0);

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !busyRef.current) {
        e.preventDefault();
        onCancelRef.current();
        return;
      }
      if (e.key !== "Tab") return;

      const focusables = panelRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (!focusables || focusables.length === 0) return;

      const first = focusables[0]!;
      const last = focusables[focusables.length - 1]!;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", handleKeyDown);
      restoreFocusRef.current?.focus?.();
      restoreFocusRef.current = null;
    };
  }, [open]);

  if (!rendered) return null;

  const state = open ? "open" : "closed";

  async function loadMfaFactor(): Promise<string | null> {
    const supabase = createSupabaseBrowserClient();
    const { data: factors, error: factorsError } =
      await supabase.auth.mfa.listFactors();
    if (factorsError) return null;
    const factor =
      factors?.totp?.find((f) => f.status === "verified") ??
      factors?.all?.find(
        (f) => f.factor_type === "totp" && f.status === "verified",
      );
    return factor?.id ?? null;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (mfaRequired) {
      const code = mfaCode.trim();
      if (!/^\d{6,8}$/.test(code)) {
        setError("Enter the 6-digit code from your authenticator app.");
        return;
      }
      setBusy(true);
      try {
        const factorId = mfaFactorId ?? (await loadMfaFactor());
        if (!factorId) {
          setError(
            "No authenticator factor found. Open Account security to finish MFA setup.",
          );
          return;
        }
        const supabase = createSupabaseBrowserClient();
        const { error: verifyError } =
          await supabase.auth.mfa.challengeAndVerify({ factorId, code });
        if (verifyError) {
          setError(
            verifyError.message || "Invalid or expired authenticator code.",
          );
          return;
        }
        setMfaCode("");
        onVerified();
      } catch {
        setError("Network error while verifying your code. Please try again.");
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!password) {
      setError("Enter your account password.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/auth/step-up", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        const message =
          json?.error?.message ?? "Password verification failed.";
        if (/authenticator|multi-factor/i.test(message)) {
          setMfaRequired(true);
          setMfaFactorId(await loadMfaFactor());
          setPassword("");
          setError(null);
          return;
        }
        setError(message);
        return;
      }
      setPassword("");
      onVerified();
    } catch {
      setError("Network error while verifying your password. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      data-state={state}
      role="dialog"
      aria-modal="true"
      aria-labelledby="step-up-title"
      className={`coax-modal-backdrop fixed inset-0 z-[60] flex items-center justify-center bg-coax-overlay p-4 backdrop-blur-sm ${
        open ? "pointer-events-auto" : "pointer-events-none"
      }`}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy && open) onCancel();
      }}
    >
      <div
        ref={panelRef}
        data-state={state}
        className="coax-glass-modal coax-modal-panel max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-3xl border"
      >
        <Card title={title} titleId="step-up-title" description={description}>
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && <Alert tone="danger">{error}</Alert>}
            {mfaRequired ? (
              <Input
                id="step-up-mfa-code"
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
            ) : (
              <Input
                id="step-up-password"
                label="Account password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            )}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" status={busy ? "submitting" : "idle"} disabled={busy}>
                {busy ? "Verifying…" : "Verify"}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={onCancel}
              >
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
}

export function isStepUpRequiredResponse(
  status: number,
  json: { error?: { message?: string; code?: string } } | null,
): boolean {
  return (
    status === 403 &&
    Boolean(json?.error?.message?.includes("STEP_UP_REQUIRED"))
  );
}
