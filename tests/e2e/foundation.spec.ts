import { expect, test } from "@playwright/test";

test.describe("COAX V1 application foundation", () => {
  test("renders home page with separate owner and staff portals", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", {
        name: /Your clinic\. One calm workspace/i,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Clinic Owner \/ Manager/i }),
    ).toBeVisible();
    // The "Staff Join" link is in the desktop section navigation (aria-label="Section navigation")
    await expect(
      page.getByRole("navigation", { name: "Section navigation" }).getByRole("link", { name: "Staff Join", exact: true }),
    ).toBeVisible();
  });

  test("renders separate onboarding foundation routes", async ({ page }) => {
    await page.goto("/onboarding/owner");
    await expect(
      page.getByRole("heading", { name: /Clinic Owner & Manager Portal/i }),
    ).toBeVisible();

    await page.goto("/onboarding/staff");
    await expect(
      page.getByRole("heading", { name: /Clinic Staff Registration/i }),
    ).toBeVisible();
  });
});
