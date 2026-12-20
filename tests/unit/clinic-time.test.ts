import { describe, expect, it } from "vitest";
import {
  clinicLocalToUtcIso,
  formatClinicDateTimeLabel,
} from "@/lib/time/clinic-time";

/**
 * Pins the browser-side clinic-local → UTC conversion used by the approval
 * booking flow, mirroring the server-side clinicLocalMinutesToUtc contract.
 */
describe("clinicLocalToUtcIso", () => {
  it("maps clinic-local morning to the correct UTC instant (negative offset)", () => {
    expect(
      clinicLocalToUtcIso("2026-12-13", 9 * 60, "America/New_York"),
    ).toBe("2026-12-13T14:00:00.000Z");
  });

  it("maps clinic-local afternoon to the correct UTC instant (positive offset)", () => {
    expect(
      clinicLocalToUtcIso("2026-12-13", 13 * 60, "Asia/Kolkata"),
    ).toBe("2026-12-13T07:30:00.000Z");
  });

  it("handles a daylight-saving transition day", () => {
    expect(
      clinicLocalToUtcIso("2026-03-08", 9 * 60, "America/New_York"),
    ).toBe("2026-03-08T13:00:00.000Z");
  });

  it("falls back to UTC when no timezone is known", () => {
    expect(clinicLocalToUtcIso("2026-12-13", 9 * 60, null)).toBe(
      "2026-12-13T09:00:00.000Z",
    );
  });

  it("falls back to UTC for an invalid timezone instead of throwing", () => {
    expect(clinicLocalToUtcIso("2026-12-13", 9 * 60, "Not/AZone")).toBe(
      "2026-12-13T09:00:00.000Z",
    );
  });
});

describe("formatClinicDateTimeLabel", () => {
  it("renders the instant in the clinic timezone (no UTC marker)", () => {
    const label = formatClinicDateTimeLabel(
      "2026-12-13T14:00:00.000Z",
      "America/New_York",
    );
    expect(label).toContain("9:00 AM");
    expect(label).not.toMatch(/GMT|UTC/);
  });

  it("falls back to an unambiguous UTC label for an invalid timezone", () => {
    const label = formatClinicDateTimeLabel(
      "2026-12-13T14:00:00.000Z",
      "Not/AZone",
    );
    expect(label).toMatch(/GMT|UTC/);
  });

  it("renders UTC labels for UTC clinics", () => {
    const label = formatClinicDateTimeLabel("2026-12-13T14:00:00.000Z", "UTC");
    expect(label).toContain("2:00 PM");
  });
});
