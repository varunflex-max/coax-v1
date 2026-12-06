import { describe, expect, it } from "vitest";
import { getVisibleAdminNavItems } from "@/lib/auth/navigation";
import {
  bookingRequestSchema,
  MAX_CLINICS_PER_ACCOUNT,
  SUBSCRIPTION_PLANS,
} from "@/modules/contracts";

describe("Stage 6 frontend contracts & role navigation", () => {
  it("filters admin sidebar navigation by role", () => {
    const ownerLabels = getVisibleAdminNavItems(["owner"]).map((i) => i.label);
    expect(ownerLabels).toContain("Subscription & Billing");
    expect(ownerLabels).toContain("Staff & Codes");

    const managerLabels = getVisibleAdminNavItems(["manager"]).map(
      (i) => i.label,
    );
    expect(managerLabels).not.toContain("Subscription & Billing");
    expect(managerLabels).toContain("Website & Treatments");

    const receptionistLabels = getVisibleAdminNavItems(["receptionist"]).map(
      (i) => i.label,
    );
    expect(receptionistLabels).toEqual([
      "Dashboard",
      "Appointments",
      "Patients",
      "Dentist Schedule",
    ]);

    const dentistLabels = getVisibleAdminNavItems(["dentist"]).map(
      (i) => i.label,
    );
    expect(dentistLabels).toContain("Dentist Schedule");
    expect(dentistLabels).not.toContain("Staff & Codes");
  });

  it("preserves approved V1 subscription plan limits and pricing", () => {
    expect(MAX_CLINICS_PER_ACCOUNT).toBe(5);
    expect(SUBSCRIPTION_PLANS).toHaveLength(3);
    expect(SUBSCRIPTION_PLANS[1].priceSummary).toContain("$59");
    expect(SUBSCRIPTION_PLANS[2].priceSummary).toContain("$329");
  });

  it("validates public booking form input with Zod", () => {
    expect(
      bookingRequestSchema.safeParse({
        treatmentId: "tr-cleaning",
        fullName: "Jane Doe",
        email: "jane@example.com",
        phone: "+1 555-0100",
        preferredDate: "2026-12-04",
        slotOrWindow: "09:00 AM",
      }).success,
    ).toBe(true);

    expect(
      bookingRequestSchema.safeParse({
        treatmentId: "tr-cleaning",
        fullName: "",
        email: "not-an-email",
        phone: "123",
        preferredDate: "",
        slotOrWindow: "",
      }).success,
    ).toBe(false);
  });
});
