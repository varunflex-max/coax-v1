import { z } from "zod";

export type ActionErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "LOCKED"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR";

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
