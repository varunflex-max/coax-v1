import { describe, expect, it } from "vitest";
import { hasClinicPermission } from "@/lib/auth/roles";
import { clinicSlugSchema } from "@/lib/validation/common";
import { extractClinicSlug } from "@/middleware";

describe("COAX V1 foundation", () => {
  it("validates clinic subdomain slugs with Zod", () => {
    expect(clinicSlugSchema.safeParse("bright-smile").success).toBe(true);
    expect(clinicSlugSchema.safeParse("ab").success).toBe(false);
    expect(clinicSlugSchema.safeParse("invalid_slug!").success).toBe(false);
  });

  it("enforces core RBAC boundaries", () => {
    expect(hasClinicPermission(["owner"], "subscription:manage")).toBe(true);
    expect(hasClinicPermission(["manager"], "subscription:manage")).toBe(false);
    expect(hasClinicPermission(["receptionist"], "clinical_notes:read")).toBe(
      false,
    );
    expect(hasClinicPermission(["dentist"], "clinical_notes:write")).toBe(true);
    expect(
      hasClinicPermission(["owner", "dentist"], "subscription:manage"),
    ).toBe(true);
  });

  it("extracts clinic slug from subdomain hosts only", () => {
    expect(extractClinicSlug("brightsmile.coax.com", "coax.com")).toBe(
      "brightsmile",
    );
    expect(extractClinicSlug("app.coax.com", "coax.com")).toBeNull();
    expect(extractClinicSlug("localhost:3000", "coax.com")).toBeNull();
  });
});
