import { z } from "zod";

export type ActionErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "LOCKED"
  | "INTERNAL_ERROR";

export type ActionResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      error: {
        code: ActionErrorCode;
        message: string;
        fieldErrors?: Record<string, string[]>;
      };
    };

export const clinicSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, "Clinic slug must be at least 3 characters.")
  .max(48, "Clinic slug must be at most 48 characters.")
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "Clinic slug may only contain lowercase letters, numbers, and hyphens.",
  );

export const uuidSchema = z.string().uuid("Invalid identifier.");

export function validationErrorResult<T>(
  error: z.ZodError,
): ActionResult<T> {
  return {
    ok: false,
    error: {
      code: "VALIDATION_ERROR",
      message: "Please check the highlighted fields.",
      fieldErrors: error.flatten().fieldErrors as Record<string, string[]>,
    },
  };
}
