"use client";

import * as React from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  buildSnapshotKey,
  createIndexedDbOfflineStore,
  SNAPSHOT_TTL_MS,
  type CachedAppointmentItem,
  type CachedScheduleSnapshot,
  type DraftEntityType,
  type OfflineStoreAdapter,
  type PendingDraft,
} from "@/lib/offline/db";
import {
  createDebouncedRunner,
  replayPendingDrafts,
} from "@/lib/offline/sync-manager";

export interface OfflineContextValue {
  userId: string;
  clinicId: string;
  clinicSlug: string;
  networkStatus: "online" | "offline";
  syncStatus: "idle" | "syncing" | "has_conflicts" | "error";
  lastSyncedAt: string | null;
  drafts: PendingDraft[];
  unauthorizedNotice: string | null;
  storageUnavailable: boolean;
  saveScheduleSnapshot: (
    dateYmd: string,
    appointments: CachedAppointmentItem[],
  ) => Promise<void>;
  getScheduleSnapshot: (
    dateYmd: string,
  ) => Promise<CachedScheduleSnapshot | null>;
  queueDraft: (input: {
    entityType: DraftEntityType;
    entityId: string;
    payload: Record<string, unknown>;
    baseUpdatedAt: string | null;
  }) => Promise<PendingDraft>;
  retrySync: () => Promise<void>;
  discardDraft: (draftId: string) => Promise<void>;
  resolveConflictOverwrite: (draftId: string) => Promise<void>;
  resolveConflictKeepServer: (draftId: string) => Promise<void>;
  purgeUserCache: () => Promise<void>;
}

const OfflineContext = React.createContext<OfflineContextValue | null>(null);

export function useOfflineContext(): OfflineContextValue {
  const ctx = React.useContext(OfflineContext);
  if (!ctx) {
    throw new Error("useOfflineContext must be used within OfflineProvider.");
  }
  return ctx;
}

export function OfflineProvider({
  userId,
  clinicId,
  clinicSlug,
  children,
}: {
  userId: string;
  clinicId: string;
  clinicSlug: string;
  children: React.ReactNode;
}) {
  const storeRef = React.useRef<OfflineStoreAdapter | null>(null);
  if (!storeRef.current) {
    storeRef.current = createIndexedDbOfflineStore();
  }

  const [networkStatus, setNetworkStatus] = React.useState<"online" | "offline">(
    () =>
      typeof navigator !== "undefined" && !navigator.onLine
        ? "offline"
        : "online",
  );
  const [syncStatus, setSyncStatus] = React.useState<
    "idle" | "syncing" | "has_conflicts" | "error"
  >("idle");
  const [lastSyncedAt, setLastSyncedAt] = React.useState<string | null>(null);
  const [drafts, setDrafts] = React.useState<PendingDraft[]>([]);
  const [unauthorizedNotice, setUnauthorizedNotice] = React.useState<
    string | null
  >(null);
  const [storageUnavailable, setStorageUnavailable] = React.useState(false);

  const refreshDrafts = React.useCallback(async () => {
    try {
      const list = await storeRef.current!.listDrafts(userId, clinicId);
      setDrafts(list);
      if (list.some((d) => d.status === "conflict")) {
        setSyncStatus("has_conflicts");
      } else if (list.some((d) => d.status === "failed")) {
        setSyncStatus("error");
      } else {
        setSyncStatus("idle");
      }
    } catch {
      setStorageUnavailable(true);
    }
  }, [userId, clinicId]);

  const runSync = React.useCallback(async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    setSyncStatus("syncing");
    setUnauthorizedNotice(null);
    const summary = await replayPendingDrafts(
      storeRef.current!,
      userId,
      clinicId,
    );
    if (summary.unauthorized) {
      setUnauthorizedNotice(
        "Your session expired or clinic access was revoked. Unauthorized local drafts were cleared.",
      );
      setDrafts([]);
      setSyncStatus("error");
      return;
    }
    if (summary.synced.length > 0) {
      setLastSyncedAt(new Date().toISOString());
    }
    await refreshDrafts();
  }, [userId, clinicId, refreshDrafts]);

  // Register Service Worker and load initial drafts
  React.useEffect(() => {
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Non-fatal if SW registration fails in dev/private mode
      });
    }
    void refreshDrafts();
  }, [refreshDrafts]);

  // Debounced reconnect sync & online/offline listeners
  React.useEffect(() => {
    const debouncedSync = createDebouncedRunner(() => {
      void runSync();
    }, 600);

    const handleOnline = () => {
      setNetworkStatus("online");
      debouncedSync();
    };
    const handleOffline = () => {
      setNetworkStatus("offline");
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [runSync]);

  // Purge local cache on Supabase SIGNED_OUT event (FR-009)
  React.useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        void storeRef.current?.purgeUser(userId);
        setDrafts([]);
      }
    });
    return () => {
      subscription.unsubscribe();
    };
  }, [userId]);

  const saveScheduleSnapshot = React.useCallback(
    async (dateYmd: string, appointments: CachedAppointmentItem[]) => {
      const now = new Date();
      const snapshot: CachedScheduleSnapshot = {
        key: buildSnapshotKey(userId, clinicId, dateYmd),
        userId,
        clinicId,
        clinicSlug,
        dateYmd,
        appointments,
        lastSyncedAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + SNAPSHOT_TTL_MS).toISOString(),
      };
      try {
        await storeRef.current!.saveSnapshot(snapshot);
        setLastSyncedAt(snapshot.lastSyncedAt);
      } catch {
        setStorageUnavailable(true);
      }
    },
    [userId, clinicId, clinicSlug],
  );

  const getScheduleSnapshot = React.useCallback(
    async (dateYmd: string) => {
      try {
        return await storeRef.current!.getSnapshot(userId, clinicId, dateYmd);
      } catch {
        setStorageUnavailable(true);
        return null;
      }
    },
    [userId, clinicId],
  );

  const queueDraft = React.useCallback(
    async (input: {
      entityType: DraftEntityType;
      entityId: string;
      payload: Record<string, unknown>;
      baseUpdatedAt: string | null;
    }) => {
      const now = new Date().toISOString();
      const draft: PendingDraft = {
        draftId: crypto.randomUUID(),
        userId,
        clinicId,
        entityType: input.entityType,
        entityId: input.entityId,
        payload: input.payload,
        baseUpdatedAt: input.baseUpdatedAt,
        status: "pending",
        createdAt: now,
        updatedAt: now,
      };
      await storeRef.current!.saveDraft(draft);
      await refreshDrafts();
      return draft;
    },
    [userId, clinicId, refreshDrafts],
  );

  const resolveConflictOverwrite = React.useCallback(
    async (draftId: string) => {
      const draft = await storeRef.current!.getDraft(draftId);
      if (!draft) return;
      await storeRef.current!.saveDraft({
        ...draft,
        baseUpdatedAt: draft.conflictServerUpdatedAt ?? draft.baseUpdatedAt,
        status: "pending",
        conflictServerRecord: undefined,
        errorMessage: undefined,
        updatedAt: new Date().toISOString(),
      });
      await runSync();
    },
    [runSync],
  );

  const resolveConflictKeepServer = React.useCallback(
    async (draftId: string) => {
      await storeRef.current!.deleteDraft(draftId);
      await refreshDrafts();
    },
    [refreshDrafts],
  );

  const discardDraft = resolveConflictKeepServer;

  const purgeUserCache = React.useCallback(async () => {
    await storeRef.current!.purgeUser(userId);
    setDrafts([]);
  }, [userId]);

  return (
    <OfflineContext.Provider
      value={{
        userId,
        clinicId,
        clinicSlug,
        networkStatus,
        syncStatus,
        lastSyncedAt,
        drafts,
        unauthorizedNotice,
        storageUnavailable,
        saveScheduleSnapshot,
        getScheduleSnapshot,
        queueDraft,
        retrySync: runSync,
        discardDraft,
        resolveConflictOverwrite,
        resolveConflictKeepServer,
        purgeUserCache,
      }}
    >
      {children}
    </OfflineContext.Provider>
  );
}
