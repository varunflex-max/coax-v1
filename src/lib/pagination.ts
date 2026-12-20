/**
 * Shared pagination contract and response envelope for list endpoints.
 * Keeping construction in one place prevents shape drift between API routes
 * and the client pages that consume them.
 */

export interface PaginationParams {
  limit?: number;
  offset?: number;
  cursor?: string;
}

export interface PaginationInfo {
  limit: number;
  offset: number;
  total: number;
  hasMore: boolean;
  nextCursor?: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  pagination: PaginationInfo;
}

const DEFAULT_PAGE_LIMIT = 20;
const MAX_PAGE_LIMIT = 100;

function sanitizeLimit(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(Math.max(Math.trunc(value), 1), MAX_PAGE_LIMIT);
}

function sanitizeOffset(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(Math.trunc(value), 0);
}

/** Parses `limit`/`offset` query parameters with safe bounds. */
export function parsePaginationParams(searchParams: URLSearchParams): {
  limit: number;
  offset: number;
} {
  const limit = sanitizeLimit(
    Number.parseInt(
      searchParams.get("limit") ?? String(DEFAULT_PAGE_LIMIT),
      10,
    ),
    DEFAULT_PAGE_LIMIT,
  );
  const offset = sanitizeOffset(
    Number.parseInt(searchParams.get("offset") ?? "0", 10),
  );
  return { limit, offset };
}

/** Normalizes service-level pagination input with the same bounds. */
export function normalizePagination(pagination?: PaginationParams): {
  limit: number;
  offset: number;
} {
  return {
    limit: sanitizeLimit(pagination?.limit ?? DEFAULT_PAGE_LIMIT, DEFAULT_PAGE_LIMIT),
    offset: sanitizeOffset(pagination?.offset ?? 0),
  };
}

/** Builds the standard `{ data, pagination }` list response envelope. */
export function buildPaginatedResponse<T>(
  data: T[],
  params: { limit: number; offset: number; total: number },
): PaginatedResponse<T> {
  const hasMore = params.offset + params.limit < params.total;
  return {
    data,
    pagination: {
      limit: params.limit,
      offset: params.offset,
      total: params.total,
      hasMore,
      nextCursor: hasMore ? String(params.offset + params.limit) : undefined,
    },
  };
}
