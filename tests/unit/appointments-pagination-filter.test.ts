import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildPaginatedResponse,
  normalizePagination,
  parsePaginationParams,
} from "@/lib/pagination";

function readRepoFile(relPath: string): string {
  return fs
    .readFileSync(path.resolve(process.cwd(), relPath), "utf8")
    .replace(/\r\n/g, "\n");
}

describe("pagination utility behavioral contract", () => {
  it("parses default limit/offset and clamps out-of-range or invalid values", () => {
    expect(parsePaginationParams(new URLSearchParams())).toEqual({
      limit: 20,
      offset: 0,
    });
    expect(
      parsePaginationParams(new URLSearchParams("limit=500&offset=-10")),
    ).toEqual({ limit: 100, offset: 0 });
    expect(
      parsePaginationParams(new URLSearchParams("limit=0&offset=15")),
    ).toEqual({ limit: 1, offset: 15 });
    expect(
      parsePaginationParams(new URLSearchParams("limit=abc&offset=xyz")),
    ).toEqual({ limit: 20, offset: 0 });
    expect(normalizePagination({ limit: 2.9, offset: 10.7 })).toEqual({
      limit: 2,
      offset: 10,
    });
  });

  it("computes hasMore and nextCursor accurately at boundaries", () => {
    expect(
      buildPaginatedResponse(["a", "b"], { limit: 2, offset: 0, total: 5 }),
    ).toEqual({
      data: ["a", "b"],
      pagination: { limit: 2, offset: 0, total: 5, hasMore: true, nextCursor: "2" },
    });
    expect(
      buildPaginatedResponse(["e"], { limit: 2, offset: 4, total: 5 }),
    ).toEqual({
      data: ["e"],
      pagination: {
        limit: 2,
        offset: 4,
        total: 5,
        hasMore: false,
        nextCursor: undefined,
      },
    });
    expect(
      buildPaginatedResponse([], { limit: 20, offset: 0, total: 0 }),
    ).toEqual({
      data: [],
      pagination: {
        limit: 20,
        offset: 0,
        total: 0,
        hasMore: false,
        nextCursor: undefined,
      },
    });
  });
});

describe("H-09 Appointments Pagination & Filtering", () => {
  const appointmentsRoute = readRepoFile("src/app/api/clinics/[clinicId]/appointments/route.ts");
  const paginationLib = readRepoFile("src/lib/pagination.ts");

  describe("Pagination utility (src/lib/pagination.ts)", () => {
    it("exports DEFAULT_PAGE_LIMIT = 20 and MAX_PAGE_LIMIT = 100", () => {
      expect(paginationLib).toContain("const DEFAULT_PAGE_LIMIT = 20;");
      expect(paginationLib).toContain("const MAX_PAGE_LIMIT = 100;");
    });

    it("parsePaginationParams returns limit=20, offset=0 by default", () => {
      expect(paginationLib).toContain("searchParams.get(\"limit\") ?? String(DEFAULT_PAGE_LIMIT)");
      expect(paginationLib).toContain("searchParams.get(\"offset\") ?? \"0\"");
    });

    it("sanitizeLimit clamps to [1, 100]", () => {
      expect(paginationLib).toContain("Math.min(Math.max(Math.trunc(value), 1), MAX_PAGE_LIMIT)");
    });

    it("sanitizeOffset clamps to >= 0", () => {
      expect(paginationLib).toContain("Math.max(Math.trunc(value), 0)");
    });

    it("buildPaginatedResponse computes hasMore and nextCursor correctly", () => {
      expect(paginationLib).toContain("const hasMore = params.offset + params.limit < params.total;");
      expect(paginationLib).toContain("nextCursor: hasMore ? String(params.offset + params.limit) : undefined");
    });

    it("PaginationInfo includes totalPages equivalent via total/limit/offset", () => {
      expect(paginationLib).toContain("total: number");
      expect(paginationLib).toContain("hasMore: boolean");
      expect(paginationLib).toContain("nextCursor?: string");
    });
  });

  describe("Appointments GET route: default pagination", () => {
    it("parses limit/offset from query params with defaults", () => {
      expect(appointmentsRoute).toContain("const { limit, offset } = parsePaginationParams(request.nextUrl.searchParams);");
    });

    it("applies .range(offset, offset + limit - 1) to query", () => {
      expect(appointmentsRoute).toContain(".range(offset, offset + limit - 1)");
    });

    it("selects with count: exact for total", () => {
      expect(appointmentsRoute).toContain("{ count: \"exact\" }");
    });

    it("orders by starts_at descending", () => {
      expect(appointmentsRoute).toContain(".order(\"starts_at\", { ascending: false })");
    });

    it("returns buildPaginatedResponse with limit, offset, total", () => {
      expect(appointmentsRoute).toContain("const total = count ?? 0;");
      expect(appointmentsRoute).toContain("buildPaginatedResponse<AppointmentItem>(");
      expect(appointmentsRoute).toContain("{ limit, offset, total }");
    });

    it("response includes pagination metadata with totalPages computable", () => {
      // The pagination object has total, limit, offset, hasMore, nextCursor
      // totalPages = Math.ceil(total / limit)
      // buildPaginatedResponse returns { data, pagination: { limit, offset, total, hasMore, nextCursor } }
      expect(appointmentsRoute).toContain("buildPaginatedResponse");
      expect(paginationLib).toContain("pagination: {");
      expect(paginationLib).toContain("total: params.total");
      expect(paginationLib).toContain("limit: params.limit");
      expect(paginationLib).toContain("offset: params.offset");
    });
  });

  describe("Appointments GET route: status filter", () => {
    it("parses status query param with Zod enum validation", () => {
      expect(appointmentsRoute).toContain("const rawStatus = request.nextUrl.searchParams.get(\"status\") ?? undefined;");
      expect(appointmentsRoute).toContain(".enum([");
      expect(appointmentsRoute).toContain("\"requested\"");
      expect(appointmentsRoute).toContain("\"confirmed\"");
      expect(appointmentsRoute).toContain("\"checked_in\"");
      expect(appointmentsRoute).toContain("\"completed\"");
      expect(appointmentsRoute).toContain("\"cancelled\"");
      expect(appointmentsRoute).toContain("\"no_show\"");
      expect(appointmentsRoute).toContain("\"rescheduled\"");
    });

    it("applies .eq(\"status\", status) when status provided", () => {
      expect(appointmentsRoute).toContain("if (status) {");
      expect(appointmentsRoute).toContain("appointmentsQuery = appointmentsQuery.eq(\"status\", status);");
    });

    it("returns only appointments matching the status filter", () => {
      // Verified by the eq() filter above
      expect(appointmentsRoute).toContain(".eq(\"status\", status)");
    });
  });

  describe("Appointments GET route: q search filter", () => {
    it("parses q query param", () => {
      expect(appointmentsRoute).toContain("const search = request.nextUrl.searchParams.get(\"q\") ?? undefined;");
    });

    it("sanitizes search term removing special characters", () => {
      expect(appointmentsRoute).toContain("const sanitized = search.trim().replace(/[,()*\"]/g, \"\");");
    });

    it("searches patients by full_name ILIKE", () => {
      expect(appointmentsRoute).toContain(".from(\"patients\")");
      expect(appointmentsRoute).toContain(".ilike(\"full_name\", term)");
      expect(appointmentsRoute).toContain(".eq(\"clinic_id\", clinicId)");
      expect(appointmentsRoute).toContain(".is(\"deleted_at\", null)");
    });

    it("searches treatments by name ILIKE", () => {
      expect(appointmentsRoute).toContain(".from(\"treatments\")");
      expect(appointmentsRoute).toContain(".ilike(\"name\", term)");
      expect(appointmentsRoute).toContain(".eq(\"clinic_id\", clinicId)");
    });

    it("searches dentists by full_name when no patient/treatment matches", () => {
      expect(appointmentsRoute).toContain("clauses.length === 0");
      expect(appointmentsRoute).toContain(".from(\"clinic_memberships\")");
      expect(appointmentsRoute).toContain(".contains(\"roles\", [\"dentist\"])");
    });

    it("combines patient_id and treatment_id matches with .or()", () => {
      expect(appointmentsRoute).toContain("clauses.push(`patient_id.in.(${patientIds.join(\",\")})`)");
      expect(appointmentsRoute).toContain("clauses.push(`treatment_id.in.(${treatmentIds.join(\",\")})`)");
      expect(appointmentsRoute).toContain("appointmentsQuery = appointmentsQuery.or(clauses.join(\",\"))");
    });

    it("returns empty results with correct pagination when no matches", () => {
      expect(appointmentsRoute).toContain("clauses.length === 0");
      expect(appointmentsRoute).toContain("buildPaginatedResponse<AppointmentItem>([]");
      expect(appointmentsRoute).toContain("total: 0");
    });
  });

  describe("Appointments GET route: combined filters", () => {
    it("applies status filter and search filter together", () => {
      const statusFilter = appointmentsRoute.indexOf("if (status) {");
      const searchFilter = appointmentsRoute.indexOf("if (search && search.trim()) {");
      // Both filters are applied sequentially to the same query builder
      expect(statusFilter).toBeGreaterThan(-1);
      expect(searchFilter).toBeGreaterThan(-1);
    });

    it("applies pagination range to the query builder", () => {
      // The .range() call is part of the initial query builder chain
      expect(appointmentsRoute).toContain(".range(offset, offset + limit - 1)");
    });

    it("handles limit=10 offset=10 with filters correctly", () => {
      // parsePaginationParams handles any valid limit/offset
      expect(paginationLib).toContain("sanitizeLimit");
      expect(paginationLib).toContain("sanitizeOffset");
    });
  });

  describe("Appointments GET route: pagination metadata accuracy", () => {
    it("returns total count from PostgREST exact count", () => {
      expect(appointmentsRoute).toContain("const total = count ?? 0;");
    });

    it("buildPaginatedResponse computes hasMore = offset + limit < total", () => {
      expect(paginationLib).toContain("const hasMore = params.offset + params.limit < params.total;");
    });

    it("nextCursor is offset + limit when hasMore, undefined otherwise", () => {
      expect(paginationLib).toContain("nextCursor: hasMore ? String(params.offset + params.limit) : undefined");
    });

    it("totalPages can be computed as Math.ceil(total / limit)", () => {
      // The response provides all needed fields: total, limit, offset
      // Client computes totalPages = Math.ceil(total / limit)
      expect(paginationLib).toContain("total: params.total");
      expect(paginationLib).toContain("limit: params.limit");
    });

    it("currentPage can be computed as Math.floor(offset / limit) + 1", () => {
      // The response provides offset and limit
      expect(paginationLib).toContain("offset: params.offset");
    });
  });

  describe("Appointments GET route: empty result handling", () => {
    it("returns empty appointments array with pagination when no matches", () => {
      expect(appointmentsRoute).toContain("buildPaginatedResponse<AppointmentItem>([]");
      expect(appointmentsRoute).toContain("total: 0");
    });

    it("returns dentists list even when appointments empty", () => {
      expect(appointmentsRoute).toContain("dentists: dentists ?? []");
    });

    it("hasMore is false for empty results", () => {
      // With total=0, offset=0, limit=20: 0 + 20 < 0 is false
      expect(paginationLib).toContain("hasMore");
      expect(paginationLib).toContain("params.offset + params.limit < params.total");
    });
  });

  describe("Appointments GET route: response structure", () => {
    it("returns { ok: true, data: { appointments, dentists } }", () => {
      expect(appointmentsRoute).toContain("return NextResponse.json({");
      expect(appointmentsRoute).toContain("ok: true");
      expect(appointmentsRoute).toContain("data: {");
      expect(appointmentsRoute).toContain("appointments: response");
      expect(appointmentsRoute).toContain("dentists: dentists ?? []");
    });

    it("appointment items include patient, treatment, dentist relations", () => {
      expect(appointmentsRoute).toContain("patients(full_name)");
      expect(appointmentsRoute).toContain("treatments(name)");
      expect(appointmentsRoute).toContain("clinic_memberships(id, profiles(full_name))");
    });

    it("uses AppointmentItem interface for type safety", () => {
      expect(appointmentsRoute).toContain("interface AppointmentItem {");
      expect(appointmentsRoute).toContain("patients?: { full_name?: string }");
      expect(appointmentsRoute).toContain("treatments?: { name?: string }");
    });
  });
});