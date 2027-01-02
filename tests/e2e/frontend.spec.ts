import { expect, test } from "@playwright/test";

const isPlaceholderSupabase =
  !process.env.NEXT_PUBLIC_SUPABASE_URL ||
  process.env.NEXT_PUBLIC_SUPABASE_URL.includes("ci-placeholder.supabase.co");

test.describe("COAX V1 Stage 6 frontend journeys", () => {
  test("staff onboarding rejects a code that is not a live issued code", async ({
    page,
  }) => {
    if (isPlaceholderSupabase) {
      await page.route("**/api/onboarding/staff*", async (route) => {
        if (route.request().method() !== "GET") {
          await route.continue();
          return;
        }
        await route.fulfill({
          status: 404,
          contentType: "application/json",
          body: JSON.stringify({
            ok: false,
            error: {
              code: "NOT_FOUND",
              message:
                "This registration code is invalid, expired, or already used. Ask your Clinic Owner or Manager for a new code.",
            },
          }),
        });
      });
    }

    await page.goto("/onboarding/staff", { waitUntil: "networkidle" });

    await page.getByLabel(/Staff Email/i).fill("new.dentist@example.com");
    const codeInput = page.getByLabel(/Registration Code/i);
    await codeInput.fill("INVALID-CODE");
    await expect(codeInput).toHaveValue("INVALID-CODE");
    await page.getByRole("button", { name: /Verify Registration Code/i }).click();
    await expect(
      page.getByText(/invalid, expired, or already used/i),
    ).toBeVisible();

    // No demo/preview codes exist in production: a formerly-demo code must
    // not verify or fake-join without a real issued code in the database.
    await codeInput.fill("COAX-DENT-84F2");
    await expect(codeInput).toHaveValue("COAX-DENT-84F2");
    await page.getByRole("button", { name: /Verify Registration Code/i }).click();
    await expect(
      page.getByText(/invalid, expired, or already used/i),
    ).toBeVisible();
    await expect(page.getByText(/Bound Role:/i)).toHaveCount(0);
  });

  test("public clinic route has no demo fallback when clinic is unseeded (BUG-007)", async ({
    page,
  }) => {
    if (isPlaceholderSupabase) {
      await page.route("**/api/site/brightsmile", async (route) => {
        if (route.request().method() !== "GET") {
          await route.continue();
          return;
        }
        await route.fulfill({
          status: 404,
          contentType: "application/json",
          body: JSON.stringify({
            ok: false,
            error: {
              code: "NOT_FOUND",
              message: "Clinic not found.",
            },
          }),
        });
      });
    }

    await page.goto("/site/brightsmile");
    await expect(
      page.getByRole("heading", { name: /Page not found/i }),
    ).toBeVisible();
    await expect(page.getByText(/Bright Smile Dental Clinic/i)).toHaveCount(0);

    await page.goto("/site/brightsmile/book");
    await expect(
      page.getByRole("heading", { name: /Clinic Not Found/i }),
    ).toBeVisible();
    await expect(page.getByText(/does not exist or is not available for booking/i)).toBeVisible();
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
