import { expect, test } from "@playwright/test";

test.describe("COAX V1 Stage 6 frontend journeys", () => {
  test("staff onboarding rejects a code that is not a live issued code", async ({
    page,
  }) => {
    await page.goto("/onboarding/staff", { waitUntil: "domcontentloaded" });

    await page.getByLabel(/Staff Email/i).fill("new.dentist@example.com");
    await page.getByLabel(/Registration Code/i).fill("INVALID-CODE");
    await page.getByRole("button", { name: /Verify Registration Code/i }).click();
    await expect(
      page.getByText(/invalid, expired, or already used/i),
    ).toBeVisible();

    // No demo/preview codes exist in production: a formerly-demo code must
    // not verify or fake-join without a real issued code in the database.
    await page.getByLabel(/Registration Code/i).fill("COAX-DENT-84F2");
    await page.getByRole("button", { name: /Verify Registration Code/i }).click();
    await expect(
      page.getByText(/invalid, expired, or already used/i),
    ).toBeVisible();
    await expect(page.getByText(/Bound Role:/i)).toHaveCount(0);
  });

  test("public clinic site and instant vs approval booking work", async ({
    page,
  }) => {
    await page.goto("/site/brightsmile");
    await expect(page.getByText(/Bright Smile Dental Clinic/i).first()).toBeVisible();
    await expect(page.getByText(/Routine Dental Cleaning/i)).toBeVisible();

    await page.goto("/site/brightsmile/book");
    await page.getByLabel(/Full Name/i).fill("Alice Morgan");
    await page.getByLabel(/^Email/i).fill("alice@example.com");
    await page.getByLabel(/Phone/i).fill("+1 555-0199");
    await page.getByRole("button", { name: /Confirm Instant Appointment/i }).click();
    await expect(page.getByText(/Appointment Confirmed/i)).toBeVisible();
  });

  test("clinic admin and platform admin require authentication (BUG-001)", async ({
    page,
  }) => {
    await page.goto("/site/brightsmile/admin/patients/pat-1");
    await expect(page).toHaveURL(/\/onboarding\/owner\?next=/);
    await expect(page.getByLabel(/Role Preview/i)).toHaveCount(0);

    await page.goto("/platform-admin");
    await expect(page).toHaveURL(/\/onboarding\/owner\?next=(?:%2F|\/)platform-admin/);
  });
});
