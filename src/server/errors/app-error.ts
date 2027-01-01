import { NextResponse } from "next/server";
import { ZodError } from "zod";
import type { ActionErrorCode } from "@/lib/validation/common";
import { logApiEvent } from "@/server/logging/api-logger";

export type AppErrorCode = ActionErrorCode;

const HTTP_STATUS_MAP: Record<AppErrorCode, number> = {
  VALIDATION_ERROR: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  LOCKED: 423,
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
};

export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly status: number;
  readonly fieldErrors?: Record<string, string[]>;

  constructor(
    code: AppErrorCode,
    message: string,
    fieldErrors?: Record<string, string[]>,
  ) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = HTTP_STATUS_MAP[code];
    this.fieldErrors = fieldErrors;
  }
}

export class OptimisticConflictError extends Error {
  readonly serverUpdatedAt: string;
  readonly serverRecord: Record<string, unknown>;

  constructor(
    message: string,
    serverUpdatedAt: string,
    serverRecord: Record<string, unknown>,
  ) {
    super(message);
    this.name = "OptimisticConflictError";
    this.serverUpdatedAt = serverUpdatedAt;
    this.serverRecord = serverRecord;
  }
}

export function toErrorResponse(
  err: unknown,
  context?: { endpoint?: string; method?: string; requestId?: string },
) {
  if (err instanceof SyntaxError) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid JSON request body.",
        },
      },
      { status: 400 },
    );
  }

  if (err instanceof ZodError) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid request payload.",
          fieldErrors: err.flatten().fieldErrors,
        },
      },
      { status: 400 },
    );
  }

  if (err instanceof OptimisticConflictError) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "CONFLICT",
          message: err.message,
          serverUpdatedAt: err.serverUpdatedAt,
          serverRecord: err.serverRecord,
        },
      },
      { status: 409 },
    );
  }

  // Check for AppError using instanceof first, then fallback to name check
  // (instanceof can fail across module boundaries in Next.js)
  const isAppError =
    err instanceof AppError ||
    (err && typeof err === "object" && "name" in err && err.name === "AppError" && "code" in err && "status" in err);

  if (isAppError) {
    const appErr = err as AppError;
    if (appErr.status >= 500) {
      logApiEvent({
        severity: "ERROR",
        endpoint: context?.endpoint ?? "unknown",
        method: context?.method ?? "UNKNOWN",
        status: appErr.status,
        durationMs: 0,
        requestId: context?.requestId,
        errorCategory: appErr.code,
      });
    }
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: appErr.code,
          message: appErr.message,
          fieldErrors: appErr.fieldErrors,
        },
      },
      { status: appErr.status },
    );
  }

  // Only treat PostgREST PGRST116 (0 rows returned by .single()) as 404,
  // and never return raw database/PostgREST error messages to the client.
  if (
    err &&
    typeof err === "object" &&
    "code" in err &&
    (err as Record<string, unknown>).code === "PGRST116"
  ) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "NOT_FOUND",
          message: "Resource not found.",
        },
      },
      { status: 404 },
    );
  }

  logApiEvent({
    severity: "ERROR",
    endpoint: context?.endpoint ?? "unknown",
    method: context?.method ?? "UNKNOWN",
    status: 500,
    durationMs: 0,
    requestId: context?.requestId,
    errorCategory: err instanceof Error ? err.name : "UNHANDLED_ERROR",
  });

  return NextResponse.json(
    {
      ok: false,
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected server error occurred.",
      },
    },
    { status: 500 },
  );
}
