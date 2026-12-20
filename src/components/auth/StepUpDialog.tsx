"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormControls";
import { Alert, Card } from "@/components/ui/Primitives";

/**
 * Modal shown when a sensitive API call returns STEP_UP_REQUIRED (403). It
 * re-authenticates the user via POST /api/auth/step-up, which sets a
 * short-lived httpOnly signed cookie, then invokes onVerified so the caller
 * can retry the original action.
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
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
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
        setError(json?.error?.message ?? "Password verification failed.");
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
      role="dialog"
      aria-modal="true"
      aria-labelledby="step-up-title"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4"
    >
      <div className="w-full max-w-md">
        <Card title={title} description={description}>
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && <Alert tone="danger">{error}</Alert>}
            <Input
              id="step-up-password"
              label="Account password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={busy}>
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
