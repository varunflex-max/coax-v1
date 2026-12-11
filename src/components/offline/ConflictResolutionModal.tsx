"use client";

import * as React from "react";
import type { PendingDraft } from "@/lib/offline/db";
import { useOfflineContext } from "@/components/offline/OfflineProvider";
import { Button } from "@/components/ui/Button";

export function ConflictResolutionModal({
  draft,
  onClose,
}: {
  draft: PendingDraft;
  onClose: () => void;
}) {
  const { resolveConflictOverwrite, resolveConflictKeepServer } =
    useOfflineContext();
  const [copied, setCopied] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  const draftJson = JSON.stringify(draft.payload, null, 2);
  const serverJson = JSON.stringify(draft.conflictServerRecord ?? {}, null, 2);

  React.useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(draftJson);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="conflict-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <div className="w-full max-w-2xl rounded-lg bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <h2
            id="conflict-modal-title"
            className="text-base font-semibold text-slate-900"
          >
            Sync Conflict ({draft.entityType.replace("_", " ")})
          </h2>
          <button
            type="button"
            aria-label="Close conflict dialog"
            onClick={onClose}
            className="rounded px-2 py-0.5 text-xs font-medium text-slate-500 hover:bg-slate-100"
          >
            Close
          </button>
        </div>
        <p className="mt-1 text-sm text-slate-600">
          {draft.errorMessage ??
            "This record was updated on the server while you were offline."}
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <p className="mb-1 text-xs font-semibold uppercase text-slate-500">
              Your Offline Draft
            </p>
            <pre className="max-h-56 overflow-auto rounded border border-amber-200 bg-amber-50 p-2 text-xs text-slate-800">
              {draftJson}
            </pre>
          </div>
          <div>
            <p className="mb-1 text-xs font-semibold uppercase text-slate-500">
              Current Server Record
            </p>
            <pre className="max-h-56 overflow-auto rounded border border-slate-200 bg-slate-50 p-2 text-xs text-slate-800">
              {serverJson}
            </pre>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button size="sm" variant="secondary" onClick={() => void handleCopy()}>
            {copied ? "Copied!" : "Copy Text"}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await resolveConflictKeepServer(draft.draftId);
              setBusy(false);
              onClose();
            }}
          >
            Keep Server
          </Button>
          <Button
            size="sm"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await resolveConflictOverwrite(draft.draftId);
              setBusy(false);
              onClose();
            }}
          >
            Overwrite with Draft
          </Button>
        </div>
      </div>
    </div>
  );
}
