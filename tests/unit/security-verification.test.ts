import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import {
  LEGAL_DOCUMENTS,
  LEGAL_DOC_TYPES,
  canonicalLegalDocumentText,
  getLegalDocument,
  isLegalDocType,
} from "@/modules/legal/documents";
import {
  hashLegalDocument,
  legalAcceptanceInputSchema,
} from "@/modules/legal/service";
import { submitClinicVerificationSchema } from "@/modules/clinics/verification";
import {
  evaluateMfaLogin,
  requireSensitiveStepUp,
  signStepUpToken,
  verifyStepUpToken,
} from "@/server/auth/step-up";
import {
  assertSameOrigin,
  getClientIp,
  hashIpForAudit,
  isSameOriginRequest,
  resolveClientIp,
} from "@/server/http/request";
import { AppError } from "@/server/errors/app-error";
import { GET as legalGet, POST as legalPost } from "@/app/api/legal/accept/route";
import { POST as stepUpPost } from "@/app/api/auth/step-up/route";
import { POST as resendPost } from "@/app/api/auth/resend-verification/route";
import { GET as mfaGet, POST as mfaPost } from "@/app/api/auth/mfa/route";
import { POST as submitVerificationPost } from "@/app/api/clinics/[clinicId]/verification/route";
import { POST as reviewVerificationPost } from "@/app/api/platform-admin/clinics/[clinicId]/verification/route";

const VALID_UUID = "11111111-1111-4111-8111-111111111111";

describe("versioned legal documents and acceptance validation", () => {
  it("publishes Terms, Privacy, and Cookie notices with version + hash", () => {
    expect(LEGAL_DOC_TYPES).toEqual(["terms", "privacy", "cookie"]);
    for (const type of LEGAL_DOC_TYPES) {
      const doc = getLegalDocument(type);
      expect(doc.type).toBe(type);
      expect(doc.version).toBe("1.0");
      expect(doc.effectiveDate).toBe("2026-12-20");
      expect(doc.sections.length).toBeGreaterThanOrEqual(4);
      expect(canonicalLegalDocumentText(doc)).toContain(`version:${doc.version}`);
      expect(hashLegalDocument(type)).toMatch(/^[0-9a-f]{64}$/);
    }
    expect(hashLegalDocument("terms")).toBe(hashLegalDocument("terms"));
    expect(hashLegalDocument("terms")).not.toBe(hashLegalDocument("privacy"));
    expect(isLegalDocType("terms")).toBe(true);
    expect(isLegalDocType("marketing")).toBe(false);
    expect(Object.keys(LEGAL_DOCUMENTS)).toHaveLength(3);
  });

  it("validates legal acceptance payloads", () => {
    expect(
      legalAcceptanceInputSchema.parse({
        docTypes: ["terms", "privacy"],
        context: "onboarding",
      }),
    ).toEqual({ docTypes: ["terms", "privacy"], context: "onboarding" });
    expect(() => legalAcceptanceInputSchema.parse({ docTypes: [] })).toThrow();
    expect(() =>
      legalAcceptanceInputSchema.parse({ docTypes: ["unknown"] }),
    ).toThrow();
    expect(() =>
      legalAcceptanceInputSchema.parse({
        docTypes: ["terms"],
        context: "not-a-context",
      }),
    ).toThrow();
  });
});

describe("step-up token and MFA evaluation", () => {
  const secret = "unit-test-step-up-secret-0123456789abcdef";
  const now = 1_800_000_000_000;
  const userId = "user-123";

  it("accepts a valid step-up token for the matching user", () => {
    const token = signStepUpToken({ userId, expiresAt: now + 60_000 }, secret);
    expect(
      verifyStepUpToken({ token, secret, expectedUserId: userId, nowMs: now }),
    ).toBe(true);
  });

  it("rejects wrong user, wrong secret, expired, tampered, and overlong tokens", () => {
    const payload = { userId, expiresAt: now + 60_000 };
    const token = signStepUpToken(payload, secret);

    expect(
      verifyStepUpToken({
        token,
        secret,
        expectedUserId: "other-user",
        nowMs: now,
      }),
    ).toBe(false);
    expect(
      verifyStepUpToken({
        token,
        secret: `${secret}-different`,
        expectedUserId: userId,
        nowMs: now,
      }),
    ).toBe(false);
    expect(
      verifyStepUpToken({
        token,
        secret,
        expectedUserId: userId,
        nowMs: now + 60_001,
      }),
    ).toBe(false);
    expect(
      verifyStepUpToken({
        token,
        secret,
        expectedUserId: userId,
        nowMs: now - 11 * 60_000,
      }),
    ).toBe(false);
    expect(
      verifyStepUpToken({
        token: `${token.slice(0, -2)}xx`,
        secret,
        expectedUserId: userId,
        nowMs: now,
      }),
    ).toBe(false);
    expect(
      verifyStepUpToken({
        token: undefined,
        secret,
        expectedUserId: userId,
        nowMs: now,
      }),
    ).toBe(false);
  });

  it("evaluates MFA login states", () => {
    expect(evaluateMfaLogin({ currentLevel: "aal2", nextLevel: "aal2" })).toBe(
      "ok",
    );
    expect(
      evaluateMfaLogin({ currentLevel: "aal1", nextLevel: "aal2" }),
    ).toBe("challenge_required");
    expect(
      evaluateMfaLogin({
        currentLevel: "aal1",
        nextLevel: "aal1",
        hasVerifiedFactor: true,
      }),
    ).toBe("enrollment_required");
    expect(evaluateMfaLogin({ currentLevel: "aal1", nextLevel: "aal1" })).toBe(
      "ok",
    );
  });

  it("fails closed when no step-up session or cookie exists", async () => {
    await expect(requireSensitiveStepUp({ id: userId })).rejects.toMatchObject({
      code: "INTERNAL_ERROR",
      message: "Unable to verify your security level. Please try again.",
    });
  });
});

describe("same-origin request guard and IP helpers", () => {
  const HOST = "app.coax.test";

  it("fails closed when Origin is absent unless Sec-Fetch-Site is same-origin", () => {
    expect(
      isSameOriginRequest({ origin: null, host: HOST, secFetchSite: null }),
    ).toBe(false);
    expect(
      isSameOriginRequest({
        origin: null,
        host: HOST,
        secFetchSite: "same-site",
      }),
    ).toBe(false);
    expect(
      isSameOriginRequest({
        origin: null,
        host: HOST,
        secFetchSite: "cross-site",
      }),
    ).toBe(false);
    expect(
      isSameOriginRequest({ origin: null, host: HOST, secFetchSite: "none" }),
    ).toBe(false);
    expect(
      isSameOriginRequest({ origin: null, host: HOST, secFetchSite: "weird" }),
    ).toBe(false);
    expect(
      isSameOriginRequest({
        origin: null,
        host: HOST,
        secFetchSite: "same-origin",
      }),
    ).toBe(true);
    expect(
      isSameOriginRequest({
        origin: "",
        host: HOST,
        secFetchSite: "same-origin",
      }),
    ).toBe(true);
  });

  it("accepts matching http(s) origins and rejects weaker Sec-Fetch-Site values", () => {
    expect(
      isSameOriginRequest({
        origin: "https://app.coax.test",
        host: HOST,
        secFetchSite: "same-origin",
      }),
    ).toBe(true);
    expect(
      isSameOriginRequest({
        origin: "HTTPS://APP.COAX.TEST",
        host: HOST,
        secFetchSite: null,
      }),
    ).toBe(true);
    expect(
      isSameOriginRequest({
        origin: "http://app.coax.test:3000",
        host: "app.coax.test:3000",
        secFetchSite: "same-origin",
      }),
    ).toBe(true);
    expect(
      isSameOriginRequest({
        origin: "https://app.coax.test",
        host: HOST,
        secFetchSite: "same-site",
      }),
    ).toBe(false);
    expect(
      isSameOriginRequest({
        origin: "https://app.coax.test",
        host: HOST,
        secFetchSite: "none",
      }),
    ).toBe(false);
    expect(
      isSameOriginRequest({
        origin: "http://app.coax.test:3000",
        host: HOST,
        secFetchSite: null,
      }),
    ).toBe(false);
  });

  it("rejects cross-origin, null, malformed, and cross-site requests", () => {
    expect(
      isSameOriginRequest({
        origin: "https://evil.example",
        host: "app.coax.test",
        secFetchSite: "cross-site",
      }),
    ).toBe(false);
    expect(
      isSameOriginRequest({
        origin: "https://evil.example",
        host: "app.coax.test",
        secFetchSite: null,
      }),
    ).toBe(false);
    expect(
      isSameOriginRequest({ origin: "null", host: "app.coax.test", secFetchSite: null }),
    ).toBe(false);
    expect(
      isSameOriginRequest({
        origin: "javascript:alert(1)",
        host: "app.coax.test",
        secFetchSite: null,
      }),
    ).toBe(false);
    expect(
      isSameOriginRequest({
        origin: "https://app.coax.test",
        host: null,
        secFetchSite: null,
      }),
    ).toBe(false);
    expect(
      isSameOriginRequest({
        origin: "https://clinic-a.coax.test",
        host: "clinic-b.coax.test",
        secFetchSite: "same-site",
      }),
    ).toBe(false);
  });

  it("assertSameOrigin throws FORBIDDEN for cross-origin or headerless mutations", () => {
    const cross = new NextRequest("https://app.coax.test/api/test", {
      method: "POST",
      headers: { origin: "https://evil.example" },
    });
    expect(() => assertSameOrigin(cross)).toThrow(AppError);
    expect(() => assertSameOrigin(cross)).toThrow(/Cross-origin/);
    try {
      assertSameOrigin(cross);
    } catch (err) {
      expect(err).toMatchObject({ code: "FORBIDDEN", status: 403 });
    }

    const differentHost = new NextRequest("https://clinic-b.coax.test/api/test", {
      method: "POST",
      headers: {
        origin: "https://clinic-a.coax.test",
        "sec-fetch-site": "same-site",
      },
    });
    expect(() => assertSameOrigin(differentHost)).toThrow(/Cross-origin/);

    const headerless = new NextRequest("https://app.coax.test/api/test", {
      method: "POST",
    });
    expect(() => assertSameOrigin(headerless)).toThrow(/Cross-origin/);

    const same = new NextRequest("https://app.coax.test/api/test", {
      method: "POST",
      headers: { origin: "https://app.coax.test", "sec-fetch-site": "same-origin" },
    });
    expect(() => assertSameOrigin(same)).not.toThrow();

    const sameWithoutFetchSite = new NextRequest("https://app.coax.test/api/test", {
      method: "POST",
      headers: { origin: "https://app.coax.test" },
    });
    expect(() => assertSameOrigin(sameWithoutFetchSite)).not.toThrow();
  });

  it("normalizes client IPs and hashes them for audit metadata", () => {
    const viaCf = new NextRequest("https://app.coax.test", {
      headers: {
        "cf-connecting-ip": "203.0.113.5",
        "x-forwarded-for": "1.2.3.4, 198.51.100.7",
      },
    });
    expect(getClientIp(viaCf)).toBe("203.0.113.5");

    const viaForwarded = new NextRequest("https://app.coax.test", {
      headers: { "x-forwarded-for": "1.2.3.4, 198.51.100.7" },
    });
    expect(getClientIp(viaForwarded)).toBe("198.51.100.7");

    const none = new NextRequest("https://app.coax.test");
    expect(getClientIp(none)).toBe("unknown");

    const hashed = hashIpForAudit("203.0.113.5");
    expect(hashed).toMatch(/^[0-9a-f]{64}$/);
    expect(hashed).not.toContain("203.0.113.5");
    expect(hashIpForAudit("203.0.113.5")).toBe(hashed);
  });

  it("resolves client IPs fail-closed in production and fallback outside production", () => {
    try {
      // Pure helper, explicit modes.
      expect(() =>
        resolveClientIp({}, false, { failClosed: true }),
      ).toThrowError(AppError);
      try {
        resolveClientIp({}, false, { failClosed: true });
      } catch (err) {
        expect(err).toMatchObject({
          code: "INTERNAL_ERROR",
          message: "Unable to determine client address.",
        });
      }
      expect(resolveClientIp({}, false, { failClosed: false })).toBe("unknown");
      expect(
        resolveClientIp(
          { cfConnectingIp: "203.0.113.9" },
          false,
          { failClosed: true },
        ),
      ).toBe("203.0.113.9");
      expect(() =>
        resolveClientIp({ cfConnectingIp: "!!!" }, false, { failClosed: true }),
      ).toThrowError(AppError);

      // Production getClientIp behavior.
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("TRUST_PROXY_HEADERS", "");
      const none = new NextRequest("https://app.coax.test");
      expect(() => getClientIp(none)).toThrowError(AppError);
      try {
        getClientIp(none);
      } catch (err) {
        expect(err).toMatchObject({ code: "INTERNAL_ERROR" });
      }

      const viaCf = new NextRequest("https://app.coax.test", {
        headers: { "cf-connecting-ip": "203.0.113.5" },
      });
      expect(getClientIp(viaCf)).toBe("203.0.113.5");

      const viaForwarded = new NextRequest("https://app.coax.test", {
        headers: { "x-forwarded-for": "1.2.3.4, 198.51.100.7" },
      });
      expect(() => getClientIp(viaForwarded)).toThrowError(AppError);

      vi.stubEnv("TRUST_PROXY_HEADERS", "true");
      expect(getClientIp(viaForwarded)).toBe("198.51.100.7");

      // Non-production preserves the unknown fallback.
      vi.stubEnv("NODE_ENV", "test");
      vi.stubEnv("TRUST_PROXY_HEADERS", "");
      const noneInTest = new NextRequest("https://app.coax.test");
      expect(getClientIp(noneInTest)).toBe("unknown");
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("verification layer routes enforce auth and validation", () => {
  it("GET /api/legal/accept lists current document versions and hashes", async () => {
    const res = await legalGet();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(json.data.documents).toHaveLength(3);
    for (const doc of json.data.documents) {
      expect(doc.version).toBe("1.0");
      expect(doc.contentHash).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it("rejects unauthenticated access to new protected endpoints with 401", async () => {
    const legalRes = await legalPost(
      new NextRequest("http://localhost:3000/api/legal/accept", {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
        body: JSON.stringify({ docTypes: ["terms"], context: "account" }),
      }),
    );
    expect(legalRes.status).toBe(401);

    const stepUpRes = await stepUpPost(
      new NextRequest("http://localhost:3000/api/auth/step-up", {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
        body: JSON.stringify({ password: "not-a-real-password" }),
      }),
    );
    expect(stepUpRes.status).toBe(401);

    const resendRes = await resendPost(
      new NextRequest("http://localhost:3000/api/auth/resend-verification", {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
      }),
    );
    expect(resendRes.status).toBe(401);

    const mfaGetRes = await mfaGet();
    expect(mfaGetRes.status).toBe(401);

    const mfaPostRes = await mfaPost(
      new NextRequest("http://localhost:3000/api/auth/mfa", {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
        body: JSON.stringify({ action: "enroll" }),
      }),
    );
    expect(mfaPostRes.status).toBe(401);

    const submitRes = await submitVerificationPost(
      new NextRequest(
        `http://localhost:3000/api/clinics/${VALID_UUID}/verification`,
        {
          method: "POST",
          headers: { origin: "http://localhost:3000" },
          body: JSON.stringify({
            legalBusinessName: "BrightSmile Dental LLC",
            registrationNumber: "REG-2026-1",
          }),
        },
      ),
      { params: Promise.resolve({ clinicId: VALID_UUID }) },
    );
    expect(submitRes.status).toBe(401);

    const reviewRes = await reviewVerificationPost(
      new NextRequest(
        `http://localhost:3000/api/platform-admin/clinics/${VALID_UUID}/verification`,
        {
          method: "POST",
          headers: { origin: "http://localhost:3000" },
          body: JSON.stringify({ action: "approve" }),
        },
      ),
      { params: Promise.resolve({ clinicId: VALID_UUID }) },
    );
    expect(reviewRes.status).toBe(401);
  });

  it("blocks cross-origin browser mutations before auth", async () => {
    const res = await stepUpPost(
      new NextRequest("https://app.coax.test/api/auth/step-up", {
        method: "POST",
        headers: { origin: "https://evil.example" },
        body: JSON.stringify({ password: "x" }),
      }),
    );
    expect(res.status).toBe(403);
  });

  it("validates clinic verification details", () => {
    expect(
      submitClinicVerificationSchema.parse({
        legalBusinessName: "BrightSmile Dental LLC",
        registrationNumber: "REG-2026-000123",
      }),
    ).toMatchObject({ legalBusinessName: "BrightSmile Dental LLC" });
    expect(() =>
      submitClinicVerificationSchema.parse({
        legalBusinessName: "A",
        registrationNumber: "REG-1",
      }),
    ).toThrow();
    expect(() =>
      submitClinicVerificationSchema.parse({
        legalBusinessName: "BrightSmile Dental LLC",
        registrationNumber: "REG\n<script>",
      }),
    ).toThrow();
  });

  it("wires legal links, cookie consent banner, and security page into the app shell", () => {
    const root = process.cwd();
    const layout = fs.readFileSync(
      path.join(root, "src/app/layout.tsx"),
      "utf8",
    );
    const footer = fs.readFileSync(path.join(root, "src/app/page.tsx"), "utf8");
    expect(layout).toContain("CookieConsentBanner");
    expect(footer).toContain('href="/legal/terms"');
    expect(footer).toContain('href="/legal/privacy"');
    expect(footer).toContain('href="/legal/cookies"');
    expect(
      fs.existsSync(path.join(root, "src/app/legal/[doc]/page.tsx")),
    ).toBe(true);
    expect(
      fs.existsSync(path.join(root, "src/app/settings/security/page.tsx")),
    ).toBe(true);
    expect(
      fs.existsSync(
        path.join(root, "src/app/site/[slug]/admin/verification/page.tsx"),
      ),
    ).toBe(true);
  });
});
