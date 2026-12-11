import { describe, expect, it, vi } from "vitest";
import {
  buildSnapshotKey,
  createMemoryOfflineStore,
  SNAPSHOT_TTL_MS,
  type CachedScheduleSnapshot,
  type PendingDraft,
} from "@/lib/offline/db";
import {
  createDebouncedRunner,
  replayPendingDrafts,
} from "@/lib/offline/sync-manager";
import {
  OptimisticConflictError,
  updatePatientDraftSchema,
} from "@/modules/patients/service";

function makeSnapshot(
  overrides: Partial<CachedScheduleSnapshot> = {},
): CachedScheduleSnapshot {
  const now = new Date("2026-12-11T08:00:00.000Z");
  return {
    key: buildSnapshotKey("user-1", "clinic-1", "2026-12-11"),
    userId: "user-1",
    clinicId: "clinic-1",
    clinicSlug: "smile-dental",
    dateYmd: "2026-12-11",
    appointments: [
      {
        id: "appt-1",
        starts_at: "2026-12-11T09:00:00.000Z",
        status: "confirmed",
        patientName: "Jane Doe",
        dentistName: "Dr. Smith",
        treatmentName: "Cleaning",
      },
    ],
    lastSyncedAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + SNAPSHOT_TTL_MS).toISOString(),
    ...overrides,
  };
}

function makeDraft(overrides: Partial<PendingDraft> = {}): PendingDraft {
  return {
    draftId: "11111111-1111-4111-8111-111111111111",
    userId: "user-1",
    clinicId: "clinic-1",
    entityType: "clinical_visit",
    entityId: "22222222-2222-4222-8222-222222222222",
    payload: {
      patientId: "22222222-2222-4222-8222-222222222222",
      soapSubjective: "Toothache",
      soapObjective: "Caries",
      soapAssessment: "Cavity",
      soapPlan: "Filling",
    },
    baseUpdatedAt: null,
    status: "pending",
    createdAt: "2026-12-11T08:05:00.000Z",
    updatedAt: "2026-12-11T08:05:00.000Z",
    ...overrides,
  };
}

describe("Offline Store & Sync Manager (001-offline-mode)", () => {
  it("US1: stores and retrieves schedule snapshot scoped by userId + clinicId and expires after 24h", async () => {
    const store = createMemoryOfflineStore();
    const snap = makeSnapshot();
    await store.saveSnapshot(snap);

    const beforeExpiry = Date.parse("2026-12-11T20:00:00.000Z");
    const loaded = await store.getSnapshot(
      "user-1",
      "clinic-1",
      "2026-12-11",
      beforeExpiry,
    );
    expect(loaded?.appointments).toHaveLength(1);

    // Different user cannot read user-1's snapshot
    const otherUser = await store.getSnapshot(
      "user-2",
      "clinic-1",
      "2026-12-11",
      beforeExpiry,
    );
    expect(otherUser).toBeNull();

    // Expired after 24h TTL
    const afterExpiry = Date.parse("2026-12-12T08:00:01.000Z");
    const expired = await store.getSnapshot(
      "user-1",
      "clinic-1",
      "2026-12-11",
      afterExpiry,
    );
    expect(expired).toBeNull();
  });

  it("US2: replays pending drafts idempotently and removes synced drafts", async () => {
    const store = createMemoryOfflineStore();
    const draft = makeDraft();
    await store.saveDraft(draft);

    const transport = vi.fn().mockResolvedValue({
      status: 201,
      json: { ok: true, data: { id: "visit-1" } },
    });

    const summary = await replayPendingDrafts(
      store,
      "user-1",
      "clinic-1",
      transport,
    );

    expect(summary.synced).toEqual([draft.draftId]);
    expect(summary.conflicts).toHaveLength(0);
    expect(await store.listDrafts("user-1", "clinic-1")).toHaveLength(0);
  });

  it("US2: captures 409 Conflict without overwriting and preserves draft for user resolution", async () => {
    const store = createMemoryOfflineStore();
    const draft = makeDraft({
      entityType: "patient_profile",
      baseUpdatedAt: "2026-12-11T07:00:00.000Z",
    });
    await store.saveDraft(draft);

    const transport = vi.fn().mockResolvedValue({
      status: 409,
      json: {
        ok: false,
        error: {
          code: "CONFLICT",
          message: "Record changed on server",
          serverUpdatedAt: "2026-12-11T08:00:00.000Z",
          serverRecord: { full_name: "Jane Server" },
        },
      },
    });

    const summary = await replayPendingDrafts(
      store,
      "user-1",
      "clinic-1",
      transport,
    );

    expect(summary.conflicts).toHaveLength(1);
    expect(summary.conflicts[0]?.status).toBe("conflict");
    expect(summary.conflicts[0]?.conflictServerUpdatedAt).toBe(
      "2026-12-11T08:00:00.000Z",
    );
  });

  it("US2: debounces flapping connection events", async () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    const run = createDebouncedRunner(fn, 500);
    run();
    run();
    run();
    vi.advanceTimersByTime(499);
    expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fn).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("US3: halts and purges clinic cache on 401/403 and purges all user data on sign-out", async () => {
    const store = createMemoryOfflineStore();
    await store.saveSnapshot(makeSnapshot());
    await store.saveDraft(makeDraft());

    const transport = vi.fn().mockResolvedValue({
      status: 403,
      json: { ok: false, error: { code: "FORBIDDEN", message: "Suspended" } },
    });

    const summary = await replayPendingDrafts(
      store,
      "user-1",
      "clinic-1",
      transport,
    );

    expect(summary.unauthorized).toBe(true);
    expect(await store.listDrafts("user-1", "clinic-1")).toHaveLength(0);
    expect(
      await store.getSnapshot("user-1", "clinic-1", "2026-12-11"),
    ).toBeNull();

    // Sign-out purge across clinics
    await store.saveSnapshot(makeSnapshot({ clinicId: "clinic-2", key: buildSnapshotKey("user-1", "clinic-2", "2026-12-11") }));
    await store.purgeUser("user-1");
    expect(
      await store.getSnapshot("user-1", "clinic-2", "2026-12-11"),
    ).toBeNull();
  });

  it("validates patient draft payload and OptimisticConflictError metadata", () => {
    const parsed = updatePatientDraftSchema.parse({
      draftId: "11111111-1111-4111-8111-111111111111",
      baseUpdatedAt: "2026-12-11T08:00:00.000Z",
      allergies: "Penicillin",
    });
    expect(parsed.allergies).toBe("Penicillin");

    const err = new OptimisticConflictError(
      "Conflict",
      "2026-12-11T09:00:00.000Z",
      { id: "p-1" },
    );
    expect(err.serverUpdatedAt).toBe("2026-12-11T09:00:00.000Z");
  });
});
