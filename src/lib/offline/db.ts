export const OFFLINE_DB_NAME = "coax_offline_v1";
export const OFFLINE_DB_VERSION = 1;
export const SNAPSHOT_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export interface CachedAppointmentItem {
  id: string;
  starts_at: string;
  ends_at?: string | null;
  status: string;
  booking_type?: string;
  patientName: string;
  dentistName: string;
  treatmentName: string;
}

export interface CachedScheduleSnapshot {
  key: string; // `${userId}:${clinicId}:${dateYmd}`
  userId: string;
  clinicId: string;
  clinicSlug: string;
  dateYmd: string;
  appointments: CachedAppointmentItem[];
  lastSyncedAt: string;
  expiresAt: string;
}

export type DraftEntityType = "clinical_visit" | "patient_profile";
export type DraftStatus = "pending" | "syncing" | "conflict" | "failed";

export interface PendingDraft {
  draftId: string;
  userId: string;
  clinicId: string;
  entityType: DraftEntityType;
  entityId: string;
  payload: Record<string, unknown>;
  baseUpdatedAt: string | null;
  status: DraftStatus;
  conflictServerRecord?: Record<string, unknown>;
  conflictServerUpdatedAt?: string;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
}

export interface OfflineStoreAdapter {
  saveSnapshot(snapshot: CachedScheduleSnapshot): Promise<void>;
  getSnapshot(
    userId: string,
    clinicId: string,
    dateYmd: string,
    nowMs?: number,
  ): Promise<CachedScheduleSnapshot | null>;
  saveDraft(draft: PendingDraft): Promise<void>;
  getDraft(draftId: string): Promise<PendingDraft | null>;
  listDrafts(userId: string, clinicId: string): Promise<PendingDraft[]>;
  deleteDraft(draftId: string): Promise<void>;
  purgeUser(userId: string): Promise<void>;
  purgeClinic(userId: string, clinicId: string): Promise<void>;
}

export function buildSnapshotKey(
  userId: string,
  clinicId: string,
  dateYmd: string,
): string {
  return `${userId}:${clinicId}:${dateYmd}`;
}

export function isSnapshotExpired(
  snapshot: CachedScheduleSnapshot,
  nowMs: number = Date.now(),
): boolean {
  const exp = Date.parse(snapshot.expiresAt);
  return Number.isNaN(exp) || nowMs > exp;
}

/**
 * In-memory fallback adapter used in SSR or unit tests without IndexedDB.
 */
export function createMemoryOfflineStore(): OfflineStoreAdapter {
  const snapshots = new Map<string, CachedScheduleSnapshot>();
  const drafts = new Map<string, PendingDraft>();

  return {
    async saveSnapshot(snapshot) {
      snapshots.set(snapshot.key, { ...snapshot });
    },
    async getSnapshot(userId, clinicId, dateYmd, nowMs = Date.now()) {
      const key = buildSnapshotKey(userId, clinicId, dateYmd);
      const found = snapshots.get(key);
      if (!found) return null;
      if (isSnapshotExpired(found, nowMs)) {
        snapshots.delete(key);
        return null;
      }
      return found;
    },
    async saveDraft(draft) {
      drafts.set(draft.draftId, { ...draft });
    },
    async getDraft(draftId) {
      return drafts.get(draftId) ?? null;
    },
    async listDrafts(userId, clinicId) {
      return Array.from(drafts.values())
        .filter((d) => d.userId === userId && d.clinicId === clinicId)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    },
    async deleteDraft(draftId) {
      drafts.delete(draftId);
    },
    async purgeUser(userId) {
      for (const [k, v] of snapshots.entries()) {
        if (v.userId === userId) snapshots.delete(k);
      }
      for (const [k, v] of drafts.entries()) {
        if (v.userId === userId) drafts.delete(k);
      }
    },
    async purgeClinic(userId, clinicId) {
      for (const [k, v] of snapshots.entries()) {
        if (v.userId === userId && v.clinicId === clinicId) {
          snapshots.delete(k);
        }
      }
      for (const [k, v] of drafts.entries()) {
        if (v.userId === userId && v.clinicId === clinicId) {
          drafts.delete(k);
        }
      }
    },
  };
}

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(OFFLINE_DB_NAME, OFFLINE_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("schedule_snapshots")) {
        const snapStore = db.createObjectStore("schedule_snapshots", {
          keyPath: "key",
        });
        snapStore.createIndex("by_user", "userId", { unique: false });
      }
      if (!db.objectStoreNames.contains("pending_drafts")) {
        const draftStore = db.createObjectStore("pending_drafts", {
          keyPath: "draftId",
        });
        draftStore.createIndex("by_user_clinic", ["userId", "clinicId"], {
          unique: false,
        });
        draftStore.createIndex("by_user", "userId", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function idbReq<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function createIndexedDbOfflineStore(): OfflineStoreAdapter {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return createMemoryOfflineStore();
  }

  return {
    async saveSnapshot(snapshot) {
      const db = await openOfflineDb();
      const tx = db.transaction("schedule_snapshots", "readwrite");
      await idbReq(tx.objectStore("schedule_snapshots").put(snapshot));
      db.close();
    },
    async getSnapshot(userId, clinicId, dateYmd, nowMs = Date.now()) {
      const db = await openOfflineDb();
      const tx = db.transaction("schedule_snapshots", "readwrite");
      const store = tx.objectStore("schedule_snapshots");
      const key = buildSnapshotKey(userId, clinicId, dateYmd);
      const found = (await idbReq(store.get(key))) as
        | CachedScheduleSnapshot
        | undefined;
      if (!found) {
        db.close();
        return null;
      }
      if (isSnapshotExpired(found, nowMs)) {
        await idbReq(store.delete(key));
        db.close();
        return null;
      }
      db.close();
      return found;
    },
    async saveDraft(draft) {
      const db = await openOfflineDb();
      const tx = db.transaction("pending_drafts", "readwrite");
      await idbReq(tx.objectStore("pending_drafts").put(draft));
      db.close();
    },
    async getDraft(draftId) {
      const db = await openOfflineDb();
      const tx = db.transaction("pending_drafts", "readonly");
      const found = (await idbReq(
        tx.objectStore("pending_drafts").get(draftId),
      )) as PendingDraft | undefined;
      db.close();
      return found ?? null;
    },
    async listDrafts(userId, clinicId) {
      const db = await openOfflineDb();
      const tx = db.transaction("pending_drafts", "readonly");
      const index = tx.objectStore("pending_drafts").index("by_user_clinic");
      const rows = (await idbReq(
        index.getAll(IDBKeyRange.only([userId, clinicId])),
      )) as PendingDraft[];
      db.close();
      return (rows ?? []).sort((a, b) =>
        a.createdAt.localeCompare(b.createdAt),
      );
    },
    async deleteDraft(draftId) {
      const db = await openOfflineDb();
      const tx = db.transaction("pending_drafts", "readwrite");
      await idbReq(tx.objectStore("pending_drafts").delete(draftId));
      db.close();
    },
    async purgeUser(userId) {
      const db = await openOfflineDb();
      const tx = db.transaction(
        ["schedule_snapshots", "pending_drafts"],
        "readwrite",
      );
      const snapStore = tx.objectStore("schedule_snapshots");
      const snapKeys = (await idbReq(
        snapStore.index("by_user").getAllKeys(IDBKeyRange.only(userId)),
      )) as IDBValidKey[];
      for (const k of snapKeys) {
        await idbReq(snapStore.delete(k));
      }

      const draftStore = tx.objectStore("pending_drafts");
      const draftKeys = (await idbReq(
        draftStore.index("by_user").getAllKeys(IDBKeyRange.only(userId)),
      )) as IDBValidKey[];
      for (const k of draftKeys) {
        await idbReq(draftStore.delete(k));
      }
      db.close();
    },
    async purgeClinic(userId, clinicId) {
      const db = await openOfflineDb();
      const tx = db.transaction(
        ["schedule_snapshots", "pending_drafts"],
        "readwrite",
      );
      const snapStore = tx.objectStore("schedule_snapshots");
      const allSnaps = (await idbReq(
        snapStore.index("by_user").getAll(IDBKeyRange.only(userId)),
      )) as CachedScheduleSnapshot[];
      for (const s of allSnaps) {
        if (s.clinicId === clinicId) {
          await idbReq(snapStore.delete(s.key));
        }
      }

      const draftStore = tx.objectStore("pending_drafts");
      const draftKeys = (await idbReq(
        draftStore
          .index("by_user_clinic")
          .getAllKeys(IDBKeyRange.only([userId, clinicId])),
      )) as IDBValidKey[];
      for (const k of draftKeys) {
        await idbReq(draftStore.delete(k));
      }
      db.close();
    },
  };
}
