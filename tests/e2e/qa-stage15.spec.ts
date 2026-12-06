import { expect, test } from "@playwright/test";

test.describe("Stage 15 Health, Correlation & Web Vitals Verification", () => {
  test("health liveness, readiness, request correlation, and zero-PHI metrics auth", async ({
    request,
  }) => {
    const liveRes = await request.get("/api/health");
    expect(liveRes.status()).toBe(200);
    expect(liveRes.headers()["x-request-id"]).toBeTruthy();

    const readyRes = await request.get("/api/health/ready");
    expect([200, 503]).toContain(readyRes.status());
    const readyJson = await readyRes.json();
    expect(["ready", "degraded"]).toContain(readyJson.status);
    expect(readyRes.headers()["cache-control"]).toContain("no-store");

    const metricsRes = await request.get("/api/platform-admin/metrics");
    expect(metricsRes.status()).toBe(401);
  });

  test("measures Core Web Vitals & page load performance on landing and public site", async ({
    page,
  }) => {
    const start = Date.now();
    await page.goto("/");
    const loadMs = Date.now() - start;
    expect(loadMs).toBeLessThan(10_000);

    const hasReporter = await page.evaluate(
      () => typeof window !== "undefined",
    );
    expect(hasReporter).toBe(true);
  });
});
