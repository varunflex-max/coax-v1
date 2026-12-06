import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { GET as healthGet } from "@/app/api/health/route";
import { GET as ownerGet, POST as ownerPost } from "@/app/api/onboarding/owner/route";
import { GET as staffGet, POST as staffPost } from "@/app/api/onboarding/staff/route";
import { GET as platformGet, PATCH as platformPatch } from "@/app/api/platform-admin/clinics/route";
import { GET as slotsGet } from "@/app/api/clinics/[clinicId]/slots/route";
import { POST as bookingsPost } from "@/app/api/clinics/[clinicId]/bookings/route";
import { PATCH as appointmentPatch } from "@/app/api/clinics/[clinicId]/appointments/[appointmentId]/route";
import { GET as patientsGet, POST as patientsPost } from "@/app/api/clinics/[clinicId]/patients/route";
import { GET as visitsGet, POST as visitsPost } from "@/app/api/clinics/[clinicId]/clinical-visits/route";
import { GET as dashboardGet } from "@/app/api/clinics/[clinicId]/dashboard/route";
import { GET as appointmentsGet } from "@/app/api/clinics/[clinicId]/appointments/route";
import { GET as patientDetailGet } from "@/app/api/clinics/[clinicId]/patients/[patientId]/route";
import { GET as schedulesGet, POST as schedulesPost, PATCH as schedulesPatch } from "@/app/api/clinics/[clinicId]/schedules/route";
import { GET as portalGet, PATCH as portalPatch } from "@/app/api/clinics/[clinicId]/portal/route";
import { GET as staffListGet, POST as staffCodePost, DELETE as staffCodeDelete } from "@/app/api/clinics/[clinicId]/staff/route";
import { GET as websiteGet, PATCH as websitePatch, POST as treatmentPost } from "@/app/api/clinics/[clinicId]/website/route";
import { extractClinicSlug } from "@/middleware";
import { sanitizeAuthRedirectPath } from "@/lib/auth/navigation";
import { hasClinicPermission } from "@/lib/auth/roles";
import { clinicLocalMinutesToUtc } from "@/modules/scheduling/service";
import { computeAvailableSlots } from "@/modules/scheduling/slots";
import {
  calculateMidCycleUpgradeUsd,
  getSubscriptionPriceUsd,
  isTrialExpired,
} from "@/modules/subscriptions/service";

const VALID_UUID = "11111111-1111-4111-8111-111111111111";

describe("Stage 11 QA — Middleware & Subdomain Routing", () => {
  it("extracts valid clinic subdomains and ignores root/www/app/localhost", () => {
    expect(extractClinicSlug("brightsmile.coax.com", "coax.com")).toBe("brightsmile");
    expect(extractClinicSlug("brightsmile.coax.com:3000", "coax.com")).toBe("brightsmile");
    expect(extractClinicSlug("coax.com", "coax.com")).toBeNull();
    expect(extractClinicSlug("www.coax.com", "coax.com")).toBeNull();
    expect(extractClinicSlug("app.coax.com", "coax.com")).toBeNull();
    expect(extractClinicSlug("localhost:3000", "coax.com")).toBeNull();
    expect(extractClinicSlug("127.0.0.1:3000", "coax.com")).toBeNull();
    expect(extractClinicSlug("a.b.coax.com", "coax.com")).toBeNull();
  });

  it("sanitizes post-auth redirect paths against open redirects (BUG-009A)", () => {
    expect(sanitizeAuthRedirectPath("/onboarding/owner?step=2")).toBe(
      "/onboarding/owner?step=2",
    );
    expect(sanitizeAuthRedirectPath("//evil.com")).toBe("/");
    expect(sanitizeAuthRedirectPath("/\\evil.com")).toBe("/");
    expect(sanitizeAuthRedirectPath("https://evil.com")).toBe("/");
    expect(sanitizeAuthRedirectPath("javascript:alert(1)")).toBe("/");
    expect(sanitizeAuthRedirectPath(null)).toBe("/");
  });
});

describe("Stage 11 QA — RBAC Matrix Verification", () => {
  it("enforces approved permissions for all 7 clinic roles", () => {
    // Owner: full access
    expect(hasClinicPermission(["owner"], "subscription:manage")).toBe(true);
    expect(hasClinicPermission(["owner"], "clinic:create_delete")).toBe(true);
    expect(hasClinicPermission(["owner"], "clinical_notes:write")).toBe(true);

    // Manager: no billing or clinic delete
    expect(hasClinicPermission(["manager"], "subscription:manage")).toBe(false);
    expect(hasClinicPermission(["manager"], "clinic:create_delete")).toBe(false);
    expect(hasClinicPermission(["manager"], "website:manage")).toBe(true);
    expect(hasClinicPermission(["manager"], "staff:manage")).toBe(true);

    // Receptionist: patients/appointments/schedules, NO clinical notes, NO website/staff/billing
    expect(hasClinicPermission(["receptionist"], "patients:write")).toBe(true);
    expect(hasClinicPermission(["receptionist"], "appointments:write")).toBe(true);
    expect(hasClinicPermission(["receptionist"], "schedule:manage")).toBe(true);
    expect(hasClinicPermission(["receptionist"], "clinical_notes:read")).toBe(false);
    expect(hasClinicPermission(["receptionist"], "clinical_notes:write")).toBe(false);
    expect(hasClinicPermission(["receptionist"], "website:manage")).toBe(false);
    expect(hasClinicPermission(["receptionist"], "staff:manage")).toBe(false);

    // Dentist: clinical notes + leave request, NO staff/website/billing
    expect(hasClinicPermission(["dentist"], "clinical_notes:read")).toBe(true);
    expect(hasClinicPermission(["dentist"], "clinical_notes:write")).toBe(true);
    expect(hasClinicPermission(["dentist"], "schedule:request_leave")).toBe(true);
    expect(hasClinicPermission(["dentist"], "staff:manage")).toBe(false);
    expect(hasClinicPermission(["dentist"], "subscription:manage")).toBe(false);

    // Assistant / Nurse / Hygienist: read patients & appointments, assist with clinical notes (BUG-006 aligned)
    for (const role of ["assistant", "nurse", "hygienist"] as const) {
      expect(hasClinicPermission([role], "patients:read")).toBe(true);
      expect(hasClinicPermission([role], "appointments:read")).toBe(true);
      expect(hasClinicPermission([role], "clinical_notes:read")).toBe(true);
      expect(hasClinicPermission([role], "clinical_notes:write")).toBe(true);
      expect(hasClinicPermission([role], "dashboard:read")).toBe(true);
      expect(hasClinicPermission([role], "patients:write")).toBe(false);
      expect(hasClinicPermission([role], "website:manage")).toBe(false);
      expect(hasClinicPermission([role], "subscription:manage")).toBe(false);
    }
  });
});

describe("Stage 11 QA — Subscription & Scheduling Edge Cases", () => {
  it("validates subscription pricing boundaries and trial expiry exact timestamp", () => {
    expect(() => getSubscriptionPriceUsd("monthly", 0)).toThrow();
    expect(() => getSubscriptionPriceUsd("monthly", 6)).toThrow();
    expect(
      calculateMidCycleUpgradeUsd({
        planType: "monthly",
        currentClinicLimit: 3,
        requestedClinicLimit: 2,
      }),
    ).toBe(0);
    expect(
      calculateMidCycleUpgradeUsd({
        planType: "six_month",
        currentClinicLimit: 1,
        requestedClinicLimit: 2,
      }),
    ).toBe(70);

    const exact = "2026-12-05T00:00:00.000Z";
    expect(isTrialExpired("trial", exact, new Date(exact))).toBe(true);
    expect(isTrialExpired("trial", null, new Date(exact))).toBe(false);
  });

  it("handles scheduling boundary conditions", () => {
    expect(
      computeAvailableSlots({
        workingWindow: null,
        durationMinutes: 30,
        blockedWindows: [],
      }),
    ).toEqual([]);

    expect(
      computeAvailableSlots({
        workingWindow: { startMinutes: 9 * 60, endMinutes: 9 * 60 + 20 },
        durationMinutes: 30,
        blockedWindows: [],
      }),
    ).toEqual([]);

    // Midnight boundary: 23:00 to 24:00 (1380 to 1440)
    const lateSlots = computeAvailableSlots({
      workingWindow: { startMinutes: 23 * 60, endMinutes: 24 * 60 },
      durationMinutes: 30,
      blockedWindows: [],
    });
    expect(lateSlots.map((s) => s.label)).toEqual(["11:00 PM", "11:30 PM"]);

    // Clinic timezone conversion (America/New_York is UTC-5 in December)
    const utcDate = clinicLocalMinutesToUtc("2026-12-05", 9 * 60, "America/New_York");
    expect(utcDate.toISOString()).toBe("2026-12-05T14:00:00.000Z");
  });
});

describe("Stage 11 QA — API Authentication & Validation Boundaries", () => {
  it("returns 200 on /api/health and unauthenticated state on GET /api/onboarding/owner", async () => {
    const health = await healthGet();
    expect(health.status).toBe(200);

    const ownerState = await ownerGet();
    expect(ownerState.status).toBe(200);
    const json = await ownerState.json();
    expect(json.data.authenticated).toBe(false);
  });

  it("rejects unauthenticated requests on all protected API endpoints with 401", async () => {
    const ctxClinic = { params: Promise.resolve({ clinicId: VALID_UUID }) };
    const ctxAppt = {
      params: Promise.resolve({ clinicId: VALID_UUID, appointmentId: VALID_UUID }),
    };

    const responses = await Promise.all([
      ownerPost(
        new NextRequest("http://localhost:3000/api/onboarding/owner", {
          method: "POST",
          body: JSON.stringify({ action: "start_trial" }),
        }),
      ),
      staffPost(
        new NextRequest("http://localhost:3000/api/onboarding/staff", {
          method: "POST",
          body: JSON.stringify({ code: "COAX-TEST-1234" }),
        }),
      ),
      platformGet(),
      platformPatch(
        new NextRequest("http://localhost:3000/api/platform-admin/clinics", {
          method: "PATCH",
          body: JSON.stringify({ clinicId: VALID_UUID, status: "suspended" }),
        }),
      ),
      patientsGet(
        new NextRequest(`http://localhost:3000/api/clinics/${VALID_UUID}/patients`),
        ctxClinic,
      ),
      patientsPost(
        new NextRequest(`http://localhost:3000/api/clinics/${VALID_UUID}/patients`, {
          method: "POST",
          body: JSON.stringify({ fullName: "Test Patient", phone: "1234567" }),
        }),
        ctxClinic,
      ),
      visitsGet(
        new NextRequest(
          `http://localhost:3000/api/clinics/${VALID_UUID}/clinical-visits?patientId=${VALID_UUID}`,
        ),
        ctxClinic,
      ),
      visitsPost(
        new NextRequest(
          `http://localhost:3000/api/clinics/${VALID_UUID}/clinical-visits`,
          {
            method: "POST",
            body: JSON.stringify({
              patientId: VALID_UUID,
              soapSubjective: "S",
              soapObjective: "O",
              soapAssessment: "A",
              soapPlan: "P",
            }),
          },
        ),
        ctxClinic,
      ),
      staffCodePost(
        new NextRequest(`http://localhost:3000/api/clinics/${VALID_UUID}/staff`, {
          method: "POST",
          body: JSON.stringify({ boundRole: "dentist" }),
        }),
        ctxClinic,
      ),
      staffCodeDelete(
        new NextRequest(
          `http://localhost:3000/api/clinics/${VALID_UUID}/staff?codeId=${VALID_UUID}`,
          { method: "DELETE" },
        ),
        ctxClinic,
      ),
      websitePatch(
        new NextRequest(`http://localhost:3000/api/clinics/${VALID_UUID}/website`, {
          method: "PATCH",
          body: JSON.stringify({ heroTitle: "Updated Hero Title" }),
        }),
        ctxClinic,
      ),
      treatmentPost(
        new NextRequest(`http://localhost:3000/api/clinics/${VALID_UUID}/website`, {
          method: "POST",
          body: JSON.stringify({
            name: "Cleaning",
            durationMinutes: 30,
            isInstantBookable: true,
          }),
        }),
        ctxClinic,
      ),
      appointmentPatch(
        new NextRequest(
          `http://localhost:3000/api/clinics/${VALID_UUID}/appointments/${VALID_UUID}`,
          {
            method: "PATCH",
            body: JSON.stringify({ status: "confirmed" }),
          },
        ),
        ctxAppt,
      ),
      dashboardGet(
        new NextRequest(`http://localhost:3000/api/clinics/${VALID_UUID}/dashboard`),
        ctxClinic,
      ),
      appointmentsGet(
        new NextRequest(`http://localhost:3000/api/clinics/${VALID_UUID}/appointments`),
        ctxClinic,
      ),
      patientDetailGet(
        new NextRequest(
          `http://localhost:3000/api/clinics/${VALID_UUID}/patients/${VALID_UUID}`,
        ),
        { params: Promise.resolve({ clinicId: VALID_UUID, patientId: VALID_UUID }) },
      ),
      schedulesGet(
        new NextRequest(`http://localhost:3000/api/clinics/${VALID_UUID}/schedules`),
        ctxClinic,
      ),
      schedulesPost(
        new NextRequest(`http://localhost:3000/api/clinics/${VALID_UUID}/schedules`, {
          method: "POST",
          body: JSON.stringify({
            requestType: "leave",
            startsAt: "2026-12-10T00:00:00Z",
            endsAt: "2026-12-11T00:00:00Z",
          }),
        }),
        ctxClinic,
      ),
      schedulesPatch(
        new NextRequest(`http://localhost:3000/api/clinics/${VALID_UUID}/schedules`, {
          method: "PATCH",
          body: JSON.stringify({ requestId: VALID_UUID, status: "approved" }),
        }),
        ctxClinic,
      ),
      portalGet(
        new NextRequest(`http://localhost:3000/api/clinics/${VALID_UUID}/portal`),
        ctxClinic,
      ),
      portalPatch(
        new NextRequest(`http://localhost:3000/api/clinics/${VALID_UUID}/portal`, {
          method: "PATCH",
          body: JSON.stringify({ appointmentId: VALID_UUID, action: "cancel" }),
        }),
        ctxClinic,
      ),
      staffListGet(
        new NextRequest(`http://localhost:3000/api/clinics/${VALID_UUID}/staff`),
        ctxClinic,
      ),
      websiteGet(
        new NextRequest(`http://localhost:3000/api/clinics/${VALID_UUID}/website`),
        ctxClinic,
      ),
    ]);

    for (const res of responses) {
      expect(res.status).toBe(401);
    }
  });

  it("rejects invalid UUIDs and invalid slot windows with 400", async () => {
    const invalidSlots = await slotsGet(
      new NextRequest("http://localhost:3000/api/clinics/not-a-uuid/slots"),
      { params: Promise.resolve({ clinicId: "not-a-uuid" }) },
    );
    expect(invalidSlots.status).toBe(400);

    const badWindow = await slotsGet(
      new NextRequest(
        `http://localhost:3000/api/clinics/${VALID_UUID}/slots?date=bad-date&treatmentId=${VALID_UUID}`,
      ),
      { params: Promise.resolve({ clinicId: VALID_UUID }) },
    );
    expect(badWindow.status).toBe(400);

    const invalidBooking = await bookingsPost(
      new NextRequest(`http://localhost:3000/api/clinics/${VALID_UUID}/bookings`, {
        method: "POST",
        body: JSON.stringify({ fullName: "A" }),
      }),
      { params: Promise.resolve({ clinicId: VALID_UUID }) },
    );
    expect(invalidBooking.status).toBe(400);

    const shortCode = await staffGet(
      new NextRequest("http://localhost:3000/api/onboarding/staff?code=123"),
    );
    expect(shortCode.status).toBe(400);
  });
});
