import type { OfflineStoreAdapter, PendingDraft } from "@/lib/offline/db";

export interface SyncFetchResult {
  status: number;
  json: {
    ok?: boolean;
    data?: Record<string, unknown>;
    error?: {
      code?: string;
      message?: string;
      serverUpdatedAt?: string;
      serverRecord?: Record<string, unknown>;
    };
  };
}

export type SyncTransport = (
  draft: PendingDraft,
) => Promise<SyncFetchResult>;

export interface ReplaySummary {
  synced: string[];
  conflicts: PendingDraft[];
  failed: PendingDraft[];
  unauthorized: boolean;
}

export async function defaultSyncTransport(
  draft: PendingDraft,
): Promise<SyncFetchResult> {
  const url =
    draft.entityType === "patient_profile"
      ? `/api/clinics/${draft.clinicId}/patients/${draft.entityId}`
      : `/api/clinics/${draft.clinicId}/clinical-visits`;

  const method =
    draft.entityType === "patient_profile"
      ? "PATCH"
      : draft.baseUpdatedAt
        ? "PATCH"
        : "POST";

  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...draft.payload,
      draftId: draft.draftId,
      baseUpdatedAt: draft.baseUpdatedAt,
    }),
  });

  let json: SyncFetchResult["json"] = {};
  try {
    json = (await res.json()) as SyncFetchResult["json"];
  } catch {
    json = {};
  }

  return { status: res.status, json };
}

/**
 * Replays pending/failed drafts for a user+clinic in creation order.
 * Halts and purges clinic cache on 401/403 (FR-010).
 * Captures 409 Conflict without overwriting server data (FR-007).
 */
export async function replayPendingDrafts(
  store: OfflineStoreAdapter,
  userId: string,
  clinicId: string,
  transport: SyncTransport = defaultSyncTransport,
): Promise<ReplaySummary> {
  const drafts = await store.listDrafts(userId, clinicId);
  const summary: ReplaySummary = {
    synced: [],
    conflicts: [],
    failed: [],
    unauthorized: false,
  };

  for (const draft of drafts) {
    if (draft.status === "conflict") {
      summary.conflicts.push(draft);
      continue;
    }

    await store.saveDraft({
      ...draft,
      status: "syncing",
      updatedAt: new Date().toISOString(),
    });

    try {
      const result = await transport(draft);

      if (result.status >= 200 && result.status < 300) {
        await store.deleteDraft(draft.draftId);
        summary.synced.push(draft.draftId);
        continue;
      }

      if (result.status === 401 || result.status === 403) {
        await store.purgeClinic(userId, clinicId);
        summary.unauthorized = true;
        break;
      }

      if (result.status === 409) {
        const conflicted: PendingDraft = {
          ...draft,
          status: "conflict",
          conflictServerRecord: result.json.error?.serverRecord,
          conflictServerUpdatedAt: result.json.error?.serverUpdatedAt,
          errorMessage:
            result.json.error?.message ??
            "This record was updated on the server while you were offline.",
          updatedAt: new Date().toISOString(),
        };
        await store.saveDraft(conflicted);
        summary.conflicts.push(conflicted);
        continue;
      }

      const failedDraft: PendingDraft = {
        ...draft,
        status: "failed",
        errorMessage:
          result.json.error?.message ?? `Sync failed (HTTP ${result.status}).`,
        updatedAt: new Date().toISOString(),
      };
      await store.saveDraft(failedDraft);
      summary.failed.push(failedDraft);
    } catch (err) {
      const failedDraft: PendingDraft = {
        ...draft,
        status: "failed",
        errorMessage:
          err instanceof Error ? err.message : "Network error during sync.",
        updatedAt: new Date().toISOString(),
      };
      await store.saveDraft(failedDraft);
      summary.failed.push(failedDraft);
    }
  }

  return summary;
}

export function createDebouncedRunner(fn: () => void, delayMs = 600): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      fn();
    }, delayMs);
  };
}
