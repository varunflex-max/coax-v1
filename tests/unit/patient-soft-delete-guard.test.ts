import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createSupabaseServerClient: vi.fn(),
  requireClinicPermission: vi.fn(),
  recordClinicAuditEvent: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: mocks.createSupabaseServerClient,
}));

vi.mock("@/server/authorization/rbac", () => ({
  requireClinicPermission: mocks.requireClinicPermission,
}));

vi.mock("@/server/logging/audit", () => ({
  recordClinicAuditEvent: mocks.recordClinicAuditEvent,
}));

import {
  updateClinicPatient,
  OptimisticConflictError,
} from "@/modules/patients/service";
import { AppError } from "@/server/errors/app-error";

const CLINIC_ID = "clinic-11111111-1111-4111-8111-111111111111";
const PATIENT_ID = "patient-11111111-1111-4111-8111-111111111111";

type QueryResult = { data?: unknown; error?: unknown };
type Op = unknown[];
type QueryOps = Op[];

let queryResults: QueryResult[] = [];
let recordedQueries: QueryOps[] = [];

function makeBuilder(ops: QueryOps) {
  const builder: Record<string, unknown> = {};
  builder.update = (patch: unknown) => {
    ops.push(["update", patch]);
    return builder;
  };
  builder.select = (...args: unknown[]) => {
    ops.push(["select", ...args]);
    return builder;
  };
  builder.eq = (column: string, value: unknown) => {
    ops.push(["eq", column, value]);
    return builder;
  };
  builder.is = (column: string, value: unknown) => {
    ops.push(["is", column, value]);
    return builder;
  };
  builder.maybeSingle = async () => {
    const next = queryResults.shift();
    if (!next) throw new Error("Unexpected Supabase query (queue empty)");
    return next;
  };
  return builder;
}

function hasOp(ops: QueryOps, expected: Op): boolean {
  return ops.some(
    (op) =>
      op.length === expected.length &&
      expected.every((value, index) => op[index] === value),
  );
}

function queryAt(index: number): QueryOps {
  const query = recordedQueries[index];
  if (!query) throw new Error(`Missing recorded query at index ${index}`);
  return query;
}

beforeEach(() => {
  queryResults = [];
  recordedQueries = [];
  mocks.createSupabaseServerClient.mockResolvedValue({
    from: vi.fn(() => {
      const ops: QueryOps = [];
      recordedQueries.push(ops);
      return makeBuilder(ops);
    }),
  });
  mocks.requireClinicPermission.mockResolvedValue({
    user: { id: "user-1" },
    clinicId: CLINIC_ID,
    membershipId: "member-1",
    roles: ["owner"],
  });
  mocks.recordClinicAuditEvent.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("updateClinicPatient soft-delete guard", () => {
  it("filters deleted_at IS NULL on both the pre-fetch and the update query", async () => {
    const existing = {
      id: PATIENT_ID,
      clinic_id: CLINIC_ID,
      full_name: "Jane Doe",
      updated_at: "2026-01-01T00:00:00.000Z",
    };
    const updated = { ...existing, full_name: "Jane Updated" };
    queryResults = [
      { data: existing, error: null },
      { data: updated, error: null },
    ];

    const result = await updateClinicPatient(CLINIC_ID, PATIENT_ID, {
      fullName: "Jane Updated",
    });

    expect(result).toEqual(updated);
    expect(recordedQueries).toHaveLength(2);
    expect(hasOp(queryAt(0), ["is", "deleted_at", null])).toBe(true);
    expect(queryAt(1).some((op) => op[0] === "update")).toBe(true);
    expect(hasOp(queryAt(1), ["is", "deleted_at", null])).toBe(true);
    expect(mocks.recordClinicAuditEvent).toHaveBeenCalledOnce();
  });

  it("throws NOT_FOUND when no row updates and the latest lookup is deleted", async () => {
    const existing = {
      id: PATIENT_ID,
      clinic_id: CLINIC_ID,
      full_name: "Jane Doe",
      updated_at: "2026-01-01T00:00:00.000Z",
    };
    queryResults = [
      { data: existing, error: null },
      { data: null, error: null },
      { data: null, error: null },
    ];

    await expect(
      updateClinicPatient(CLINIC_ID, PATIENT_ID, { fullName: "Jane Updated" }),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "Patient not found in this clinic.",
    });

    expect(recordedQueries).toHaveLength(3);
    expect(hasOp(queryAt(2), ["is", "deleted_at", null])).toBe(true);
    expect(mocks.recordClinicAuditEvent).not.toHaveBeenCalled();
  });

  it("throws OptimisticConflictError with the latest active row when update loses a race", async () => {
    const existing = {
      id: PATIENT_ID,
      clinic_id: CLINIC_ID,
      full_name: "Jane Doe",
      updated_at: "2026-01-01T00:00:00.000Z",
    };
    const latest = {
      ...existing,
      full_name: "Jane Elsewhere",
      updated_at: "2026-01-02T00:00:00.000Z",
    };
    queryResults = [
      { data: existing, error: null },
      { data: null, error: null },
      { data: latest, error: null },
    ];

    let caught: unknown;
    try {
      await updateClinicPatient(CLINIC_ID, PATIENT_ID, {
        fullName: "Jane Updated",
        baseUpdatedAt: existing.updated_at,
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(OptimisticConflictError);
    expect((caught as OptimisticConflictError).serverUpdatedAt).toBe(
      latest.updated_at,
    );
    expect((caught as OptimisticConflictError).serverRecord).toEqual(latest);
    expect(caught).not.toBeInstanceOf(AppError);
    expect(hasOp(queryAt(1), ["eq", "updated_at", existing.updated_at])).toBe(
      true,
    );
    expect(mocks.recordClinicAuditEvent).not.toHaveBeenCalled();
  });
});
