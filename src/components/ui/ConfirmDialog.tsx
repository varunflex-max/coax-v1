"use client";

import * as React from "react";
import { Button } from "./Button";

/**
 * Destructive-action confirmation.
 *
 * Behaviour that matters for safety:
 * - focus moves into the dialog (to the safe action) when it opens,
 * - Tab is trapped inside it, because `aria-modal` promises the rest of the
 *   page is inert,
 * - focus returns to whatever opened it on close,
 * - Escape and a backdrop click both cancel,
 * - smooth 240ms open / 180ms close animations before DOM unmount.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  confirmVariant = "danger",
  loading = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  confirmVariant?: "primary" | "danger";
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const [rendered, setRendered] = React.useState(open);
  const panelRef = React.useRef<HTMLDivElement>(null);
  const cancelRef = React.useRef<HTMLButtonElement>(null);
  const restoreFocusRef = React.useRef<HTMLElement | null>(null);
  const onCancelRef = React.useRef(onCancel);
  const confirmVariantRef = React.useRef(confirmVariant);

  React.useEffect(() => {
    onCancelRef.current = onCancel;
    confirmVariantRef.current = confirmVariant;
  });

  React.useEffect(() => {
    if (open) {
      setRendered(true);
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

    // Land on the non-destructive choice for a destructive dialog.
    const focusTimer = window.setTimeout(() => {
      if (confirmVariantRef.current === "danger") {
        cancelRef.current?.focus();
      } else {
        panelRef.current?.focus();
      }
    }, 0);

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onCancelRef.current();
        return;
      }
      if (e.key !== "Tab") return;

      const focusables = panelRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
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

  return (
    <div
      data-state={state}
      className={`coax-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-coax-overlay p-4 backdrop-blur-md ${
        open ? "pointer-events-auto" : "pointer-events-none"
      }`}
      onClick={(event) => {
        if (event.target === event.currentTarget && open) onCancel();
      }}
    >
      <div
        ref={panelRef}
        data-state={state}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-desc"
        tabIndex={-1}
        className="coax-glass-modal coax-modal-panel w-full max-w-sm rounded-2xl border p-4 sm:p-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary/70"
      >
        <h2
          id="confirm-dialog-title"
          className="text-[15px] font-semibold text-coax-text"
        >
          {title}
        </h2>
        <p id="confirm-dialog-desc" className="mt-1.5 text-xs leading-relaxed text-coax-muted">
          {description}
        </p>
        <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button ref={cancelRef} variant="outline" disabled={loading} onClick={onCancel}>
            Cancel
          </Button>
          <Button variant={confirmVariant} loading={loading} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
