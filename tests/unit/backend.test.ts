import { describe, expect, it } from "vitest";
import { createSoapClinicalVisitSchema } from "@/modules/clinical-records/service";
import { computeAvailableSlots } from "@/modules/scheduling/slots";
import { hashRegistrationCode } from "@/modules/staff/service";
import {
  calculateMidCycleUpgradeUsd,
  getSubscriptionPriceUsd,
  isTrialExpired,
} from "@/modules/subscriptions/service";
import { assertClinicMembershipPermission } from "@/server/authorization/rbac";
import { AppError } from "@/server/errors/app-error";
import { checkRateLimit } from "@/server/rate-limit/limiter";

describe("Stage 7 backend business logic & security", () => {
  it("enforces exact approved COAX V1 subscription pricing and 5-clinic cap", () => {
    expect(getSubscriptionPriceUsd("trial", 1)).toBe(0);
    expect(() => getSubscriptionPriceUsd("trial", 2)).toThrow(AppError);

    expect(getSubscriptionPriceUsd("monthly", 1)).toBe(59);
    expect(getSubscriptionPriceUsd("monthly", 2)).toBe(79);
    expect(getSubscriptionPriceUsd("monthly", 3)).toBe(99);
    expect(getSubscriptionPriceUsd("monthly", 4)).toBe(110);
    expect(getSubscriptionPriceUsd("monthly", 5)).toBe(110);
    expect(() => getSubscriptionPriceUsd("monthly", 6)).toThrow(AppError);

    expect(getSubscriptionPriceUsd("six_month", 1)).toBe(329);
    expect(getSubscriptionPriceUsd("six_month", 2)).toBe(399);
    expect(getSubscriptionPriceUsd("six_month", 5)).toBe(399);

    expect(
      calculateMidCycleUpgradeUsd({
        planType: "monthly",
        currentClinicLimit: 1,
        requestedClinicLimit: 2,
      }),
    ).toBe(20);
  });

  it("evaluates trial expiration accurately", () => {
    const past = new Date("2026-12-01T00:00:00Z").toISOString();
    const future = new Date("2026-12-10T00:00:00Z").toISOString();
    const now = new Date("2026-12-02T12:00:00Z");

    expect(isTrialExpired("trial", past, now)).toBe(true);
    expect(isTrialExpired("trial", future, now)).toBe(false);
    expect(isTrialExpired("monthly", past, now)).toBe(false);
  });

  it("enforces server-side RBAC, locked clinic state, and clinical note isolation", () => {
    expect(() =>
      assertClinicMembershipPermission({
        clinicId: "c1",
        clinicStatus: "locked",
        membershipStatus: "active",
        roles: ["owner"],
        requiredPermission: "patients:read",
      }),
    ).toThrow(/locked or suspended/i);

    expect(() =>
      assertClinicMembershipPermission({
        clinicId: "c1",
        clinicStatus: "active",
        membershipStatus: "active",
        roles: ["receptionist"],
        requiredPermission: "clinical_notes:read",
      }),
    ).toThrow(/does not permit/i);

    expect(() =>
      assertClinicMembershipPermission({
        clinicId: "c1",
        clinicStatus: "active",
        membershipStatus: "active",
        roles: ["manager"],
        requiredPermission: "subscription:manage",
      }),
    ).toThrow(/does not permit/i);

    expect(() =>
      assertClinicMembershipPermission({
        clinicId: "c1",
        clinicStatus: "active",
        membershipStatus: "active",
        roles: ["owner", "dentist"],
        requiredPermission: "clinical_notes:write",
      }),
    ).not.toThrow();
  });

  it("computes dentist availability slots excluding blocked windows", () => {
    const slots = computeAvailableSlots({
      workingWindow: { startMinutes: 9 * 60, endMinutes: 11 * 60 },
      durationMinutes: 30,
      blockedWindows: [{ startMinutes: 9 * 60 + 30, endMinutes: 10 * 60 }],
    });

    expect(slots.map((s) => s.label)).toEqual([
      "09:00 AM",
      "10:00 AM",
      "10:30 AM",
    ]);
  });

  it("normalizes and hashes staff registration codes consistently", () => {
    expect(hashRegistrationCode(" coax-dent-84f2 ")).toBe(
      hashRegistrationCode("COAX-DENT-84F2"),
    );
  });

  it("validates structured SOAP clinical visit notes", () => {
    const valid = createSoapClinicalVisitSchema.safeParse({
      patientId: "11111111-1111-4111-8111-111111111111",
      treatmentsPerformed: ["Routine Cleaning"],
      soapSubjective: "Mild cold sensitivity on upper right molar.",
      soapObjective: "No caries detected; mild gingival inflammation.",
      soapAssessment: "Early localized gingivitis.",
      soapPlan: "Reinforce flossing and re-evaluate in 6 months.",
    });
    expect(valid.success).toBe(true);

    const missingSoap = createSoapClinicalVisitSchema.safeParse({
      patientId: "11111111-1111-4111-8111-111111111111",
      soapSubjective: "",
      soapObjective: "Exam",
      soapAssessment: "Normal",
      soapPlan: "Follow-up",
    });
    expect(missingSoap.success).toBe(false);
  });

  it("enforces rate limits on sensitive endpoints", async () => {
    const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    try {
      const key = `test-limit-${Date.now()}`;
      expect((await checkRateLimit(key, 2, 60_000)).allowed).toBe(true);
      expect((await checkRateLimit(key, 2, 60_000)).allowed).toBe(true);
      await expect(checkRateLimit(key, 2, 60_000)).rejects.toThrow(
        /Too many attempts/i,
      );
    } finally {
      if (prevUrl !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
    }
  });
});
