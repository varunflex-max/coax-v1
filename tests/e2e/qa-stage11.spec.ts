import { expect, test } from "@playwright/test";

test.describe("Stage 11 QA — Responsive & Security Surface Checks", () => {
  test("public clinic site & onboarding portals render without horizontal overflow on mobile and desktop", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    for (const viewport of [
      { width: 375, height: 812 },
      { width: 768, height: 1024 },
      { width: 1280, height: 800 },
    ]) {
      await page.setViewportSize(viewport);
      for (const route of [
        "/",
        "/onboarding/owner",
        "/onboarding/staff",
        "/site/brightsmile",
        "/site/brightsmile/book",
        "/site/brightsmile/patient",
      ]) {
        await page.goto(route);
        const overflow = await page.evaluate(() => {
          return (
            document.documentElement.scrollWidth >
            document.documentElement.clientWidth
          );
        });
        expect(overflow, `Horizontal overflow on ${route} at ${viewport.width}px`).toBe(
          false,
        );
      }
    }
  });

  test("unauthenticated users cannot access clinic admin or platform admin (BUG-001)", async ({
    page,
  }) => {
    await page.goto("/site/brightsmile/admin");
    await expect(page).toHaveURL(/\/onboarding\/owner\?next=/);
    await expect(page.getByLabel(/Role Preview/i)).toHaveCount(0);

    await page.goto("/platform-admin");
    await expect(page).toHaveURL(/\/onboarding\/owner\?next=(?:%2F|\/)platform-admin/);
    await expect(
      page.getByRole("heading", { name: /COAX Platform Administration/i }),
    ).toHaveCount(0);
  });

  test("invalid clinic slug renders not-found page instead of demo clinic fallback (BUG-007)", async ({
    page,
  }) => {
    await page.goto("/site/nonexistent-clinic-qa-test");
    await expect(
      page.getByRole("heading", { name: /Page not found/i }),
    ).toBeVisible();
    await expect(page.getByText(/Bright Smile Dental Clinic/i)).toHaveCount(0);
  });
});
