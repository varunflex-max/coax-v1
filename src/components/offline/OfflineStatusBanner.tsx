"use client";

import * as React from "react";
import { useOfflineContext } from "@/components/offline/OfflineProvider";
import { ConflictResolutionModal } from "@/components/offline/ConflictResolutionModal";
import { Button } from "@/components/ui/Button";

export function OfflineStatusBanner() {
  const {
    networkStatus,
    syncStatus,
    lastSyncedAt,
    drafts,
    unauthorizedNotice,
    storageUnavailable,
    retrySync,
    discardDraft,
  } = useOfflineContext();
  const [showConflicts, setShowConflicts] = React.useState(false);
  const [showDrafts, setShowDrafts] = React.useState(false);

  const conflictDrafts = drafts.filter((d) => d.status === "conflict");
  const pendingCount = drafts.length;

  if (
    networkStatus === "online" &&
    pendingCount === 0 &&
    !unauthorizedNotice &&
    !storageUnavailable
  ) {
    return null;
  }

  const toneClass =
    networkStatus === "offline"
      ? "border-amber-300 bg-amber-50 text-amber-900"
      : conflictDrafts.length > 0 || unauthorizedNotice
        ? "border-red-300 bg-red-50 text-red-900"
        : "border-teal-300 bg-teal-50 text-teal-900";

  return (
    <>
      <div
        role="status"
        aria-live="polite"
        className={`-mx-6 -mt-6 mb-6 border-b px-4 py-2 text-xs sm:px-6 ${toneClass}`}
      >
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">
              {networkStatus === "offline"
                ? "Offline Mode"
                : syncStatus === "syncing"
                  ? "Syncing Pending Drafts..."
                  : conflictDrafts.length > 0
                    ? "Sync Conflict Detected"
                    : "Back Online"}
            </span>
            {lastSyncedAt && (
              <span className="opacity-80">
                Last synced: {new Date(lastSyncedAt).toLocaleTimeString()}
              </span>
            )}
            {pendingCount > 0 && (
              <span className="rounded bg-white/70 px-1.5 py-0.5 font-medium">
                {pendingCount} pending draft{pendingCount === 1 ? "" : "s"}
              </span>
            )}
            {unauthorizedNotice && <span>{unauthorizedNotice}</span>}
            {storageUnavailable && (
              <span>
                Local browser storage is unavailable; offline caching/drafts are
                disabled.
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {pendingCount > 0 && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setShowDrafts((v) => !v)}
              >
                {showDrafts ? "Hide Drafts" : `View Drafts (${pendingCount})`}
              </Button>
            )}
            {conflictDrafts.length > 0 && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setShowConflicts(true)}
              >
                Resolve Conflicts ({conflictDrafts.length})
              </Button>
            )}
            {networkStatus === "online" && pendingCount > 0 && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void retrySync()}
                disabled={syncStatus === "syncing"}
              >
                Sync Now
              </Button>
            )}
          </div>
        </div>
        {showDrafts && pendingCount > 0 && (
          <div className="mx-auto mt-2 max-w-7xl space-y-1.5 border-t border-current/20 pt-2">
            {drafts.map((d) => (
              <div
                key={d.draftId}
                className="flex flex-wrap items-center justify-between gap-2 rounded bg-white/80 px-2.5 py-1.5 text-slate-800"
              >
                <div>
                  <span className="font-medium capitalize">
                    {d.entityType.replace("_", " ")}
                  </span>{" "}
                  · <span className="uppercase">{d.status}</span> ·{" "}
                  <span className="text-slate-500">
                    {new Date(d.createdAt).toLocaleTimeString()}
                  </span>
                  {d.errorMessage && (
                    <span className="ml-2 text-red-700">{d.errorMessage}</span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void discardDraft(d.draftId)}
                  className="text-xs font-medium text-red-700 hover:underline"
                >
                  Discard
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {showConflicts && conflictDrafts[0] && (
        <ConflictResolutionModal
          draft={conflictDrafts[0]}
          onClose={() => setShowConflicts(false)}
        />
      )}
    </>
  );
}
