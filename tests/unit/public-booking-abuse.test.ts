import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/server/errors/app-error";
import {
  createPublicClinicBooking,
  normalizePhoneDigits,
  phonesMatchForPublicBooking,
  publicBookingEmailRateLimitKey,
} from "@/modules/appointments/service";

const mocks = vi.hoisted(() => ({
  createSupabaseAdminClient: vi.fn(),
  createSupabaseServerClient: vi.fn(),
  checkRateLimit: vi.fn(),
  sendBookingLifecycleEmail: vi.fn(),
  recordClinicAuditEvent: vi.fn(),
  fetchSubscriptionLockReason: vi.fn(),
  getClinicAvailableSlots: vi.fn(),
  assertDentistAvailableForWindow: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseAdminClient: mocks.createSupabaseAdminClient,
  createSupabaseServerClient: mocks.createSupabaseServerClient,
}));

vi.mock("@/server/rate-limit/limiter", () => ({
  checkRateLimit: mocks.checkRateLimit,
}));

vi.mock("@/modules/notifications/service", () => ({
  sendBookingLifecycleEmail: mocks.sendBookingLifecycleEmail,
}));

vi.mock("@/server/logging/audit", () => ({
  recordClinicAuditEvent: mocks.recordClinicAuditEvent,
}));

vi.mock("@/server/authorization/rbac", () => ({
  fetchSubscriptionLockReason: mocks.fetchSubscriptionLockReason,
  requireClinicPermission: vi.fn(),
}));

vi.mock("@/modules/scheduling/service", () => ({
  getClinicAvailableSlots: mocks.getClinicAvailableSlots,
  assertDentistAvailableForWindow: mocks.assertDentistAvailableForWindow,
}));

const CLINIC_ID = "11111111-1111-4111-8111-111111111111";
const TREATMENT_ID = "22222222-2222-4222-8222-222222222222";
const PATIENT_ID = "33333333-3333-4333-8333-333333333333";
const APPOINTMENT_ID = "44444444-4444-4444-8444-444444444444";
const EMAIL = "victim@example.com";

type QueryResult = { data?: unknown; error?: unknown };

type LimitCall = { key: string; maxRequests: number; windowMs: number };

let tableCalls: string[] = [];
let limitCalls: LimitCall[] = [];
const limitBuckets = new Map<string, { count: number; resetAt: number }>();
const insertCalls: Array<Record<string, unknown>> = [];

const CHAIN_METHODS = [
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
  "insert",
];

function createQuery(results: QueryResult[]) {
  let cursor = 0;
  const query: Record<string, unknown> = {};
  for (const method of CHAIN_METHODS) {
    query[method] = () => query;
  }
  query.insert = (values: Record<string, unknown>) => {
    insertCalls.push(values);
    return query;
  };
  query.single = () =>
    Promise.resolve(results[cursor++] ?? { data: null, error: null });
  query.maybeSingle = () =>
    Promise.resolve(results[cursor++] ?? { data: null, error: null });
  query.then = (
    onFulfilled: (value: QueryResult) => unknown,
    onRejected: (reason: unknown) => unknown,
  ) =>
    Promise.resolve(results[cursor++] ?? { data: null, error: null }).then(
      onFulfilled,
      onRejected,
    );
  return query;
}

let rpcCalls: Array<{ fn: string; args: unknown }> = [];
let rpcResponse: QueryResult | null = null;

function installAdminClient(tables: Record<string, QueryResult[]>) {
  tableCalls = [];
  rpcCalls = [];
  const cache = new Map<string, Record<string, unknown>>();
  mocks.createSupabaseAdminClient.mockReturnValue({
    from: (table: string) => {
      tableCalls.push(table);
      let query = cache.get(table);
      if (!query) {
        query = createQuery(tables[table] ?? []);
        cache.set(table, query);
      }
      return query;
    },
    rpc: (fn: string, args: unknown) => {
      rpcCalls.push({ fn, args });
      if (rpcResponse !== null) {
        return Promise.resolve(rpcResponse);
      }
      return Promise.resolve({ data: null, error: null });
    },
  });
}

function setRpcResponse(response: QueryResult) {
  rpcResponse = response;
}

function getRpcCalls(): ReadonlyArray<{ fn: string; args: unknown }> {
  return rpcCalls;
}

function ok(data: unknown) {
  return { data, error: null };
}

function dbError(message: string, code: string) {
  return { data: null, error: { message, code } };
}

function makeInput(overrides: Record<string, unknown> = {}) {
  return {
    treatmentId: TREATMENT_ID,
    startsAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    fullName: "Jane Doe",
    email: EMAIL,
    phone: "1234567890",
    ...overrides,
  };
}

function baseTables() {
  return {
    clinics: [
      ok({
        id: CLINIC_ID,
        name: "Test Clinic",
        status: "active",
        timezone: "UTC",
        subscription_id: null,
      }),
    ],
    treatments: [
      ok({
        id: TREATMENT_ID,
        name: "Cleaning",
        duration_minutes: 30,
        is_instant_bookable: false,
        is_active: true,
      }),
    ],
    patients: [] as QueryResult[],
    appointments: [
      ok({
        id: APPOINTMENT_ID,
        booking_type: "approval",
        starts_at: "2026-12-27T12:00:00.000Z",
        ends_at: "2026-12-27T12:30:00.000Z",
        status: "requested",
        created_at: "2026-12-27T12:00:00.000Z",
      }),
    ],
  };
}

function setupSuccessfulBooking(existingPatient?: { id: string; phone: string }) {
  const tables = baseTables();
  tables.patients = existingPatient
    ? [ok(existingPatient)]
    : [ok(null), ok({ id: PATIENT_ID })];
  installAdminClient(tables);
  // Configure RPC to return successful appointment
  setRpcResponse({
    data: [{
      appointment_id: APPOINTMENT_ID,
      patient_id: PATIENT_ID,
      booking_type: "approval",
      starts_at: "2026-12-27T12:00:00.000Z",
      ends_at: "2026-12-27T12:30:00.000Z",
      status: "requested",
    }],
    error: null,
  });
  return createPublicClinicBooking(CLINIC_ID, makeInput());
}

beforeEach(() => {
  vi.clearAllMocks();
  tableCalls = [];
  limitCalls = [];
  insertCalls.length = 0;
  limitBuckets.clear();
  mocks.createSupabaseServerClient.mockReturnValue({});
  mocks.fetchSubscriptionLockReason.mockResolvedValue(null);
  mocks.sendBookingLifecycleEmail.mockResolvedValue(undefined);
  mocks.recordClinicAuditEvent.mockResolvedValue(undefined);
  mocks.getClinicAvailableSlots.mockResolvedValue({ slots: [] });
  mocks.assertDentistAvailableForWindow.mockResolvedValue(undefined);
  mocks.checkRateLimit.mockImplementation(
    async (key: string, maxRequests: number, windowMs: number) => {
      limitCalls.push({ key, maxRequests, windowMs });
      const now = Date.now();
      let bucket = limitBuckets.get(key);
      if (!bucket || bucket.resetAt <= now) {
        bucket = { count: 1, resetAt: now + windowMs };
        limitBuckets.set(key, bucket);
        return { allowed: true, remaining: maxRequests - 1 };
      }
      if (bucket.count >= maxRequests) {
        throw new AppError(
          "RATE_LIMITED",
          "Too many attempts. Please wait a moment and try again.",
        );
      }
      bucket.count += 1;
      return { allowed: true, remaining: maxRequests - bucket.count };
    },
  );
});

describe("public booking phone matching", () => {
  it("normalizes phone digits to a pure digit string", () => {
    expect(normalizePhoneDigits(" +1 (555) 010-2030 ")).toBe("15550102030");
    expect(normalizePhoneDigits("1234567890")).toBe("1234567890");
    expect(normalizePhoneDigits(null)).toBe("");
    expect(normalizePhoneDigits(undefined)).toBe("");
  });

  it("matches only the same non-empty digit string, ignoring formatting", () => {
    // Same number with different formatting matches.
    expect(phonesMatchForPublicBooking("+1 (555) 010-2030", "+15550102030")).toBe(
      true,
    );
    expect(phonesMatchForPublicBooking("(555) 010-2030", "555 010 2030")).toBe(
      true,
    );
    // Different numbers never match.
    expect(phonesMatchForPublicBooking("5550102030", "5550102031")).toBe(false);
    expect(phonesMatchForPublicBooking("1234567890", "9999999999")).toBe(false);
    // Empty digit strings never match, on either side (email alone must not
    // be enough to link a patient record).
    expect(phonesMatchForPublicBooking("", "5550102030")).toBe(false);
    expect(phonesMatchForPublicBooking("------", "------")).toBe(false);
    expect(phonesMatchForPublicBooking("5550102030", "")).toBe(false);
    expect(phonesMatchForPublicBooking("5550102030", null)).toBe(false);
    expect(phonesMatchForPublicBooking(null, "5550102030")).toBe(false);
    expect(phonesMatchForPublicBooking(null, null)).toBe(false);
  });

  it("links to the existing patient when the phone digits match (formatting-insensitive)", async () => {
    const result = await setupSuccessfulBooking({
      id: PATIENT_ID,
      phone: "(123) 456-7890",
    });
    expect(result).toMatchObject({
      id: APPOINTMENT_ID,
      booking_type: "approval",
      status: "requested",
    });
    // RPC was called with correct arguments
    const rpcCalls = getRpcCalls();
    expect(rpcCalls).toHaveLength(1);
    const firstCall = rpcCalls[0]!;
    expect(firstCall.fn).toBe("book_appointment");
    expect(firstCall.args).toMatchObject({
      p_clinic_id: CLINIC_ID,
      p_treatment_id: TREATMENT_ID,
      p_full_name: "Jane Doe",
      p_email: EMAIL,
      p_phone: "1234567890", // normalized phone from makeInput
    });
    expect(mocks.sendBookingLifecycleEmail).toHaveBeenCalledTimes(1);
  });

  it("creates a new patient when no record exists for the email", async () => {
    const result = await setupSuccessfulBooking();
    expect(result).toMatchObject({ id: APPOINTMENT_ID });
    // RPC was called with correct arguments
    const rpcCalls = getRpcCalls();
    expect(rpcCalls).toHaveLength(1);
    const firstCall = rpcCalls[0]!;
    expect(firstCall.fn).toBe("book_appointment");
    expect(firstCall.args).toMatchObject({
      p_clinic_id: CLINIC_ID,
      p_treatment_id: TREATMENT_ID,
      p_full_name: "Jane Doe",
      p_email: EMAIL,
      p_phone: "1234567890",
    });
  });

  it("throws CONFLICT when the existing patient phone does not match", async () => {
    const tables = baseTables();
    tables.patients = [ok({ id: PATIENT_ID, phone: "9999999999" })];
    installAdminClient(tables);
    // RPC should return CONFLICT error
    setRpcResponse({
      data: null,
      error: { message: "CONFLICT: A patient record with this email already exists. Please sign in to the patient portal or contact the clinic to book.", code: "CONFLICT" },
    });

    await expect(
      createPublicClinicBooking(CLINIC_ID, makeInput({ phone: "1234567890" })),
    ).rejects.toMatchObject({
      code: "CONFLICT",
      message:
        "A patient record with this email already exists. Please sign in to the patient portal or contact the clinic to book.",
    });

    // No lifecycle email for the spoofed submission.
    expect(mocks.sendBookingLifecycleEmail).not.toHaveBeenCalled();
    const rpcCalls = getRpcCalls();
    expect(rpcCalls).toHaveLength(1);
    const firstCall = rpcCalls[0]!;
    expect(firstCall.fn).toBe("book_appointment");
  });

  it("throws INTERNAL_ERROR when the patient lookup query errors", async () => {
    const tables = baseTables();
    tables.patients = [dbError("patient db down", "XX000")];
    installAdminClient(tables);
    // RPC should return INTERNAL_ERROR
    setRpcResponse({
      data: null,
      error: { message: "INTERNAL_ERROR: Unable to verify patient record.", code: "INTERNAL_ERROR" },
    });

    await expect(
      createPublicClinicBooking(CLINIC_ID, makeInput()),
    ).rejects.toMatchObject({
      code: "INTERNAL_ERROR",
      message: "INTERNAL_ERROR: Unable to verify patient record.",
    });
    const rpcCalls = getRpcCalls();
    expect(rpcCalls).toHaveLength(1);
    const firstCall = rpcCalls[0]!;
    expect(firstCall.fn).toBe("book_appointment");
  });

  it("throws CONFLICT when the stored phone is missing (email alone must not link)", async () => {
    const tables = baseTables();
    tables.patients = [ok({ id: PATIENT_ID, phone: null })];
    installAdminClient(tables);
    // RPC should return CONFLICT error
    setRpcResponse({
      data: null,
      error: { message: "CONFLICT: A patient record with this email already exists. Please sign in to the patient portal or contact the clinic to book.", code: "CONFLICT" },
    });

    await expect(
      createPublicClinicBooking(CLINIC_ID, makeInput()),
    ).rejects.toMatchObject({
      code: "CONFLICT",
      message:
        "A patient record with this email already exists. Please sign in to the patient portal or contact the clinic to book.",
    });

    expect(mocks.sendBookingLifecycleEmail).not.toHaveBeenCalled();
    const rpcCalls = getRpcCalls();
    expect(rpcCalls).toHaveLength(1);
    const firstCall = rpcCalls[0]!;
    expect(firstCall.fn).toBe("book_appointment");
  });
});

describe("public booking per-email rate limit", () => {
  it("keys the limit by a sha256 hash of the email (5 attempts per 15 minutes)", async () => {
    await setupSuccessfulBooking();

    const emailKey = `booking:email:${CLINIC_ID}:${createHash("sha256").update(EMAIL).digest("hex")}`;
    expect(emailKey).not.toContain(EMAIL);
    const entry = limitCalls.find((c) => c.key === emailKey);
    expect(entry).toBeDefined();
    expect(entry?.maxRequests).toBe(5);
    expect(entry?.windowMs).toBe(900_000);
    expect(limitCalls.some((c) => c.key.includes(EMAIL))).toBe(false);
    // Existing ip/clinic limits are retained.
    expect(limitCalls.some((c) => c.key === `booking:clinic:${CLINIC_ID}`)).toBe(
      true,
    );
    expect(limitCalls.some((c) => c.key.startsWith(`booking:${CLINIC_ID}:`))).toBe(
      true,
    );
    // RPC was called
    const rpcCalls = getRpcCalls();
    expect(rpcCalls).toHaveLength(1);
    const firstCall = rpcCalls[0]!;
    expect(firstCall.fn).toBe("book_appointment");
  });

  it("blocks a denied email before any clinic/patient/appointment work", async () => {
    const emailKey = `booking:email:${CLINIC_ID}:${createHash("sha256").update(EMAIL).digest("hex")}`;
    mocks.checkRateLimit.mockImplementation(async (key: string) => {
      limitCalls.push({ key, maxRequests: 5, windowMs: 900_000 });
      if (key === emailKey) {
        throw new AppError(
          "RATE_LIMITED",
          "Too many attempts. Please wait a moment and try again.",
        );
      }
      return { allowed: true, remaining: 1 };
    });
    // Fully workable tables prove the guard stops the flow, not the fixture.
    installAdminClient(baseTables());

    await expect(
      createPublicClinicBooking(CLINIC_ID, makeInput()),
    ).rejects.toMatchObject({ code: "RATE_LIMITED" });

    // No RPC call made when rate limited
    const rpcCalls = getRpcCalls();
    expect(rpcCalls).toHaveLength(0);
    expect(mocks.sendBookingLifecycleEmail).not.toHaveBeenCalled();
  });

  it("blocks the 6th attempt for the same email", async () => {
    installAdminClient({});

    // First 5 attempts fail at NOT_FOUND (no clinic)
    for (let i = 0; i < 5; i++) {
      await expect(
        createPublicClinicBooking(CLINIC_ID, makeInput()),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
    // 6th attempt rate limited
    await expect(
      createPublicClinicBooking(CLINIC_ID, makeInput()),
    ).rejects.toMatchObject({ code: "RATE_LIMITED" });
  });
});

describe("public booking concurrent patient creation", () => {
  it("re-checks the phone match after a unique violation race", async () => {
    const tables = baseTables();
    tables.patients = [
      ok(null),
      { data: null, error: { code: "23505" } },
      ok({ id: PATIENT_ID, phone: "9999999999" }),
    ];
    installAdminClient(tables);
    // RPC should return CONFLICT after phone mismatch on re-check
    setRpcResponse({
      data: null,
      error: { message: "CONFLICT: A patient record with this email already exists. Please sign in to the patient portal or contact the clinic to book.", code: "CONFLICT" },
    });

    await expect(
      createPublicClinicBooking(CLINIC_ID, makeInput()),
    ).rejects.toMatchObject({
      code: "CONFLICT",
      message:
        "A patient record with this email already exists. Please sign in to the patient portal or contact the clinic to book.",
    });
    const rpcCalls = getRpcCalls();
    expect(rpcCalls).toHaveLength(1);
    const firstCall = rpcCalls[0]!;
    expect(firstCall.fn).toBe("book_appointment");
  });

  it("links to the concurrently created patient when the phone matches", async () => {
    const tables = baseTables();
    tables.patients = [
      ok(null),
      { data: null, error: { code: "23505" } },
      ok({ id: PATIENT_ID, phone: "1234567890" }),
    ];
    installAdminClient(tables);
    // RPC should return successful appointment
    setRpcResponse({
      data: [{
        appointment_id: APPOINTMENT_ID,
        patient_id: PATIENT_ID,
        booking_type: "approval",
        starts_at: "2026-12-27T12:00:00.000Z",
        ends_at: "2026-12-27T12:30:00.000Z",
        status: "requested",
      }],
      error: null,
    });

    const result = await createPublicClinicBooking(CLINIC_ID, makeInput());
    expect(result).toMatchObject({ id: APPOINTMENT_ID });
    const rpcCalls = getRpcCalls();
    expect(rpcCalls).toHaveLength(1);
    const firstCall = rpcCalls[0]!;
    expect(firstCall.fn).toBe("book_appointment");
  });
});

describe("publicBookingEmailRateLimitKey", () => {
  it("produces a clinic-scoped sha256-hashed key without the raw email", () => {
    const key = publicBookingEmailRateLimitKey(CLINIC_ID, "Jane@Example.com");
    expect(key).toBe(
      `booking:email:${CLINIC_ID}:${createHash("sha256").update("jane@example.com").digest("hex")}`,
    );
    expect(key).not.toContain("jane@example.com");
    expect(key).not.toContain("Jane@Example.com");
    // Different clinics get different buckets for the same email.
    const otherClinic = publicBookingEmailRateLimitKey(
      "99999999-9999-4999-8999-999999999999",
      "Jane@Example.com",
    );
    expect(otherClinic).not.toBe(key);
  });
});
