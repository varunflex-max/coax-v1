import { describe, expect, it } from "vitest";
import { relationName } from "@/lib/appointments/status-display";
import {
  clinicLocalMinutesToUtc,
  getDayOfWeekInTimeZone,
} from "@/modules/scheduling/service";

/**
 * Leave requests are stored as UTC instants but authorised by calendar date in
 * the clinic's own timezone. These assertions pin the conversion the schedules
 * route depends on, so a future refactor cannot silently shift leave by a day.
 */
describe("clinic-local time to UTC", () => {
  it("maps local midnight in a negative-offset zone", () => {
    expect(
      clinicLocalMinutesToUtc("2026-12-13", 0, "America/New_York").toISOString(),
    ).toBe("2026-12-13T05:00:00.000Z");
  });

  it("maps the exclusive end of the local day in a negative-offset zone", () => {
    expect(
      clinicLocalMinutesToUtc(
        "2026-12-13",
        24 * 60,
        "America/New_York",
      ).toISOString(),
    ).toBe("2026-12-14T05:00:00.000Z");
  });

  it("maps local midnight in a positive-offset zone", () => {
    expect(
      clinicLocalMinutesToUtc("2026-12-13", 0, "Asia/Kolkata").toISOString(),
    ).toBe("2026-12-12T18:30:00.000Z");
  });

  it("is a no-op offset for UTC clinics", () => {
    expect(clinicLocalMinutesToUtc("2026-12-13", 0, "UTC").toISOString()).toBe(
      "2026-12-13T00:00:00.000Z",
    );
  });

  it("handles a daylight-saving transition day", () => {
    // 2026-03-08 is the US spring-forward day: 09:00 local is 4 hours after UTC
    // midnight-offset changes from 5 to 4.
    expect(
      clinicLocalMinutesToUtc("2026-03-08", 9 * 60, "America/New_York").toISOString(),
    ).toBe("2026-03-08T13:00:00.000Z");
  });
});

describe("weekday in clinic timezone", () => {
  it("keeps the local weekday across the UTC date boundary", () => {
    // 2026-12-13 is a Sunday; 23:30 in Kolkata is still Sunday locally while it
    // is already Sunday 18:00 UTC, but 00:30 local Monday must read Monday.
    expect(getDayOfWeekInTimeZone("2026-12-14", "Asia/Kolkata")).toBe(1);
    expect(getDayOfWeekInTimeZone("2026-12-13", "Asia/Kolkata")).toBe(0);
  });
});

describe("relationName", () => {
  it("reads full_name or name from object or 1-element array relations", () => {
    expect(relationName({ full_name: "Dr. Rao" }, "Unassigned")).toBe("Dr. Rao");
    expect(relationName([{ name: "Root Canal" }], "Treatment")).toBe("Root Canal");
    expect(relationName(undefined, "Fallback")).toBe("Fallback");
  });
});
