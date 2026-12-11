import { NextResponse } from "next/server";
import { ZodError } from "zod";
import type { ActionErrorCode, ActionResult } from "@/lib/validation/common";
import { logApiEvent } from "@/server/logging/api-logger";

export type AppErrorCode = ActionErrorCode | "RATE_LIMITED";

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

export function toActionError<T>(err: unknown): ActionResult<T> {
  if (err instanceof ZodError) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Please check the highlighted fields.",
        fieldErrors: err.flatten().fieldErrors as Record<string, string[]>,
      },
    };
  }

  if (err instanceof AppError) {
    return {
      ok: false,
      error: {
        code: err.code === "RATE_LIMITED" ? "FORBIDDEN" : err.code,
        message: err.message,
        fieldErrors: err.fieldErrors,
      },
    };
  }

  return {
    ok: false,
    error: {
      code: "INTERNAL_ERROR",
      message: "An unexpected server error occurred.",
    },
  };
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

  if (err instanceof AppError) {
    if (err.status >= 500) {
      logApiEvent({
        severity: "ERROR",
        endpoint: context?.endpoint ?? "unknown",
        method: context?.method ?? "UNKNOWN",
        status: err.status,
        durationMs: 0,
        requestId: context?.requestId,
        errorCategory: err.code,
      });
    }
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: err.code,
          message: err.message,
          fieldErrors: err.fieldErrors,
        },
      },
      { status: err.status },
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
