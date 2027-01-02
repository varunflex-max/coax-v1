import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  createSupabaseServerClient: vi.fn(),
  requireAuthenticatedUser: vi.fn(),
  requireSensitiveStepUp: vi.fn(),
  requireClinicPermission: vi.fn(),
  recordClinicAuditEvent: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: mocks.createSupabaseServerClient,
  createSupabaseAdminClient: vi.fn(),
}));

vi.mock("@/server/auth/session", () => ({
  requireAuthenticatedUser: mocks.requireAuthenticatedUser,
}));

vi.mock("@/server/auth/step-up", () => ({
  requireSensitiveStepUp: mocks.requireSensitiveStepUp,
}));

vi.mock("@/server/authorization/rbac", () => ({
  requireClinicPermission: mocks.requireClinicPermission,
}));

vi.mock("@/server/logging/audit", () => ({
  recordClinicAuditEvent: mocks.recordClinicAuditEvent,
}));

// Don't mock patients/service - let the actual implementation run with mocked Supabase client

import { GET as exportGet } from "@/app/api/clinics/[clinicId]/export/route";
import { GET as dashboardGet } from "@/app/api/clinics/[clinicId]/dashboard/route";
import { GET as patientDetailGet } from "@/app/api/clinics/[clinicId]/patients/[patientId]/route";
import { GET as appointmentsGet } from "@/app/api/clinics/[clinicId]/appointments/route";

const VALID_UUID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "user-11111111-1111-4111-8111-111111111111";
const SUBSCRIPTION_ID = "sub-11111111-1111-4111-8111-111111111111";

type QueryResult = {
  data?: unknown;
  error?: unknown;
  count?: number | null;
};

let queryQueue: Array<() => Promise<QueryResult>> = [];
let tableCalls: string[] = [];

function makeQuery() {
  const query: Record<string, unknown> = {};
  const chainMethods = [
    "select",
    "eq",
    "is",
    "in",
    "ilike",
    "gte",
    "lte",
    "order",
    "limit",
    "range",
    "contains",
    "or",
  ];
  for (const method of chainMethods) {
    query[method] = () => query;
  }
  const run = () => {
    const next = queryQueue.shift();
    if (!next) {
      throw new Error("Unexpected Supabase query (queue empty)");
    }
    return next();
  };
  query.maybeSingle = () => run();
  query.then = (
    resolve: (value: QueryResult) => unknown,
    reject: (reason: unknown) => unknown,
  ) => run().then(resolve, reject);
  return query;
}

function queueResults(results: Array<QueryResult | (() => Promise<QueryResult>)>) {
  queryQueue = results.map((result) =>
    typeof result === "function" ? result : () => Promise.resolve(result),
  );
}

beforeEach(() => {
  queryQueue = [];
  tableCalls = [];
  mocks.createSupabaseServerClient.mockResolvedValue({
    from: vi.fn((table: string) => {
      tableCalls.push(table);
      return makeQuery();
    }),
  });
  mocks.requireAuthenticatedUser.mockResolvedValue({
    id: USER_ID,
    email: "owner@example.test",
    emailConfirmed: true,
  });
  mocks.requireSensitiveStepUp.mockResolvedValue(undefined);
  mocks.recordClinicAuditEvent.mockResolvedValue(undefined);
  mocks.requireClinicPermission.mockResolvedValue({
    user: { id: USER_ID },
    clinicId: VALID_UUID,
    membershipId: "member-1",
    roles: ["owner"],
  });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("export route secondary query errors", () => {
  it("returns INTERNAL_ERROR when the subscription lookup errors (not 403 window-ended)", async () => {
    queueResults([
      {
        data: {
          id: VALID_UUID,
          name: "Test Clinic",
          slug: "test-clinic",
          timezone: "UTC",
          status: "active",
          owner_user_id: USER_ID,
          subscription_id: SUBSCRIPTION_ID,
        },
        error: null,
      },
      { data: null, error: { message: "subscription db down" } },
    ]);

    const res = await exportGet(
      new NextRequest(`http://localhost:3000/api/clinics/${VALID_UUID}/export`),
      { params: Promise.resolve({ clinicId: VALID_UUID }) },
    );

    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("INTERNAL_ERROR");
    expect(json.error.message).toBe("Unable to verify clinic subscription status.");
    expect(mocks.requireSensitiveStepUp).not.toHaveBeenCalled();
  });

  it("returns INTERNAL_ERROR when the clinic lookup errors (not 404)", async () => {
    queueResults([{ data: null, error: { message: "clinic db down" } }]);

    const res = await exportGet(
      new NextRequest(`http://localhost:3000/api/clinics/${VALID_UUID}/export`),
      { params: Promise.resolve({ clinicId: VALID_UUID }) },
    );

    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.error.code).toBe("INTERNAL_ERROR");
    expect(json.error.message).toBe("Unable to load clinic.");
  });
});

describe("dashboard route secondary query errors", () => {
  it("returns INTERNAL_ERROR when any dashboard query errors instead of zeros", async () => {
    queueResults([
      { count: 3, error: null },
      { count: 1, error: null },
      { count: null, error: { message: "patients db down" } },
      { count: 0, error: null },
      { data: [], error: null },
      { data: [], error: null },
    ]);

    const res = await dashboardGet(
      new NextRequest(`http://localhost:3000/api/clinics/${VALID_UUID}/dashboard`),
      { params: Promise.resolve({ clinicId: VALID_UUID }) },
    );

    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("INTERNAL_ERROR");
    expect(json.error.message).toBe("Unable to load clinic dashboard.");
    expect(json.data).toBeUndefined();
  });
});

describe("patient detail route secondary query errors", () => {
  it("returns INTERNAL_ERROR when the appointments query errors", async () => {
    queueResults([
      {
        data: { id: VALID_UUID, clinic_id: VALID_UUID, full_name: "Test Patient" },
        error: null,
      },
      { data: null, error: { message: "appointments db down" } },
    ]);

    const res = await patientDetailGet(
      new NextRequest(
        `http://localhost:3000/api/clinics/${VALID_UUID}/patients/${VALID_UUID}`,
      ),
      {
        params: Promise.resolve({
          clinicId: VALID_UUID,
          patientId: VALID_UUID,
        }),
      },
    );

    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("INTERNAL_ERROR");
    expect(json.error.message).toBe("Unable to load appointments.");
    expect(mocks.recordClinicAuditEvent).not.toHaveBeenCalled();
  });

  it("returns INTERNAL_ERROR when the patient query errors (not 404)", async () => {
    queueResults([
      { data: null, error: { message: "patient db down" } },
      { data: [], error: null },
    ]);

    const res = await patientDetailGet(
      new NextRequest(
        `http://localhost:3000/api/clinics/${VALID_UUID}/patients/${VALID_UUID}`,
      ),
      {
        params: Promise.resolve({
          clinicId: VALID_UUID,
          patientId: VALID_UUID,
        }),
      },
    );

    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.error.code).toBe("INTERNAL_ERROR");
    expect(json.error.message).toBe("Unable to load patient.");
  });
});

describe("appointments list route secondary query errors", () => {
  it("returns INTERNAL_ERROR when the dentists query errors", async () => {
    queueResults([
      { data: [], error: null, count: 0 },
      { data: null, error: { message: "dentists db down" } },
    ]);

    const res = await appointmentsGet(
      new NextRequest(
        `http://localhost:3000/api/clinics/${VALID_UUID}/appointments`,
      ),
      { params: Promise.resolve({ clinicId: VALID_UUID }) },
    );

    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("INTERNAL_ERROR");
    expect(json.error.message).toBe("Unable to load clinic dentists.");
  });

  it("returns INTERNAL_ERROR when the early-return dentists query errors", async () => {
    queueResults([
      { data: [], error: null },
      { data: [], error: null },
      { data: null, error: { message: "dentists db down" } },
    ]);

    const res = await appointmentsGet(
      new NextRequest(
        `http://localhost:3000/api/clinics/${VALID_UUID}/appointments?q=nomatch`,
      ),
      { params: Promise.resolve({ clinicId: VALID_UUID }) },
    );

    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("INTERNAL_ERROR");
    expect(json.error.message).toBe("Unable to load clinic dentists.");
    expect(tableCalls).toEqual([
      "appointments",
      "patients",
      "treatments",
      "clinic_memberships",
    ]);
  });
});
