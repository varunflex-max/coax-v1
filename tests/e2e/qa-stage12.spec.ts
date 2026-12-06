import { expect, test } from "@playwright/test";

test.describe("Stage 12 Security Headers & Cache-Control Verification", () => {
  test("serves hardened security headers on public pages and no-store on private APIs", async ({
    request,
  }) => {
    const homeRes = await request.get("/");
    expect(homeRes.status()).toBe(200);
    const headers = homeRes.headers();
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");

    const ownerApiRes = await request.get("/api/onboarding/owner");
    expect(ownerApiRes.status()).toBe(200);
    expect(ownerApiRes.headers()["cache-control"]).toContain("no-store");
  });
});
