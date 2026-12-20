"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";

const CONSENT_COOKIE = "coax_cookie_consent";

function readConsentChoice(): string | null {
  if (typeof document === "undefined") return null;
  const parts = document.cookie ? document.cookie.split(";") : [];
  for (const part of parts) {
    const [rawName, ...rest] = part.trim().split("=");
    if (rawName === CONSENT_COOKIE) {
      return decodeURIComponent(rest.join("="));
    }
  }
  return null;
}

/**
 * Minimal cookie notice. Essential storage only until the visitor chooses;
 * no non-essential scripts are loaded by this component.
 */
export function CookieConsentBanner() {
  const [choice, setChoice] = React.useState<string | null | undefined>(
    undefined,
  );

  React.useEffect(() => {
    setChoice(readConsentChoice());
  }, []);

  function saveChoice(value: "essential" | "all") {
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    const recorded = `${value}.${Date.now()}`;
    document.cookie = `${CONSENT_COOKIE}=${encodeURIComponent(recorded)}; Max-Age=15552000; Path=/; SameSite=Lax${secure}`;
    setChoice(recorded);
  }

  if (choice !== null) return null;

  return (
    <div
      role="region"
      aria-label="Cookie notice"
      className="fixed inset-x-0 bottom-0 z-50 border-t border-coax-border bg-coax-surface p-4 shadow-lg"
    >
      <div className="mx-auto flex max-w-5xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-coax-muted">
          COAX uses essential cookies for sign-in and security. By choosing
          &ldquo;Accept all&rdquo; you also allow optional preference and
          aggregate performance storage. Read our{" "}
          <Link
            href="/legal/cookies"
            className="font-medium text-coax-primary underline"
          >
            Cookie Notice
          </Link>{" "}
          and{" "}
          <Link
            href="/legal/privacy"
            className="font-medium text-coax-primary underline"
          >
            Privacy Notice
          </Link>
          .
        </p>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => saveChoice("essential")}
          >
            Essential only
          </Button>
          <Button size="sm" onClick={() => saveChoice("all")}>
            Accept all
          </Button>
        </div>
      </div>
    </div>
  );
}
