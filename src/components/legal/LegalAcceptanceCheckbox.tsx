"use client";

import * as React from "react";
import Link from "next/link";

export function LegalAcceptanceCheckbox({
  id,
  checked,
  onChange,
}: {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-start gap-2.5 text-xs leading-relaxed text-coax-muted">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-coax-border-input accent-coax-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary"
      />
      <label htmlFor={id} className="cursor-pointer">
        I have read and accept the current{" "}
        <Link
          href="/legal/terms"
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-coax-primary underline rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary focus-visible:ring-offset-1"
        >
          Terms of Service<span className="sr-only"> (opens in new tab)</span>
        </Link>{" "}
        and acknowledge the{" "}
        <Link
          href="/legal/privacy"
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-coax-primary underline rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary focus-visible:ring-offset-1"
        >
          Privacy Notice<span className="sr-only"> (opens in new tab)</span>
        </Link>
        , including appointment reminders and account security emails.
      </label>
    </div>
  );
}
