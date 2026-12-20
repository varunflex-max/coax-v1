import { describe, expect, it } from "vitest";
import {
  OptimisticConflictError,
  updatePatientDraftSchema,
} from "@/modules/patients/service";
import { toErrorResponse } from "@/server/errors/app-error";

describe("Patient draft validation & optimistic conflict metadata", () => {
  it("validates patient draft payload and OptimisticConflictError metadata", async () => {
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

    const res = toErrorResponse(err);
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error.serverUpdatedAt).toBe("2026-12-11T09:00:00.000Z");
    expect(body.error.serverRecord).toEqual({ id: "p-1" });
  });
});
