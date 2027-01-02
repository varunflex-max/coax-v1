"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";

const CONSENT_COOKIE = "coax_cookie_consent";
export const OPEN_COOKIE_PREFERENCES_EVENT = "coax:open-cookie-preferences";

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
 * Triggers the cookie consent banner to reopen so visitors can update or
 * withdraw their preference without manually clearing browser cookies.
 */
export function openCookiePreferences() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(OPEN_COOKIE_PREFERENCES_EVENT));
  }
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
    const handleOpen = () => setChoice(null);
    window.addEventListener(OPEN_COOKIE_PREFERENCES_EVENT, handleOpen);
    return () => {
      window.removeEventListener(OPEN_COOKIE_PREFERENCES_EVENT, handleOpen);
    };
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
      className="animate-coax-slide-up fixed inset-x-3 bottom-3 z-50 mx-auto max-w-4xl rounded-2xl border border-coax-border bg-coax-surface/95 p-4 shadow-[var(--coax-shadow-float)] backdrop-blur-md sm:inset-x-6 sm:bottom-5"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-coax-muted">
          COAX uses essential cookies for sign-in and security. By choosing
          &ldquo;Accept all&rdquo; you also allow optional preference and
          aggregate performance storage. Read our{" "}
          <Link
            href="/legal/cookie"
            className="font-medium text-coax-primary underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary focus-visible:ring-offset-2 rounded-sm"
          >
            Cookie Notice
          </Link>{" "}
          and{" "}
          <Link
            href="/legal/privacy"
            className="font-medium text-coax-primary underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary focus-visible:ring-offset-2 rounded-sm"
          >
            Privacy Notice
          </Link>
          .
        </p>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            className="min-h-11 sm:min-h-8"
            onClick={() => saveChoice("essential")}
          >
            Essential only
          </Button>
          <Button
            size="sm"
            className="min-h-11 sm:min-h-8"
            onClick={() => saveChoice("all")}
          >
            Accept all
          </Button>
        </div>
      </div>
    </div>
  );
}
