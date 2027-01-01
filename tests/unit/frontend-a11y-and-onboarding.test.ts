import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function readSource(relPath: string): string {
  return readFileSync(resolve(process.cwd(), relPath), "utf8");
}

describe("owner onboarding has no fake UI-only clinic success path", () => {
  const source = readSource("src/app/(platform)/onboarding/owner/page.tsx");

  it("never stages a synthetic clinic in local state", () => {
    expect(source).not.toContain("staged in UI preview");
    expect(source).not.toMatch(/clinic-\$\{\s*Date\.now\(\)\s*\}/);
  });

  it("initializes the clinic list empty instead of with demo rows", () => {
    expect(source).toMatch(/useState<OwnerClinicRow\[\]>\(\[\]\)/);
  });

  it("rejects unauthenticated clinic registration with a sign-in error only", () => {
    const branch = source.match(
      /if \(!authUser\) \{\s*setError\("Sign in or create an account to register your clinic\."\);\s*return;\s*\}/,
    );
    expect(branch).not.toBeNull();
    // The whole handler must not smuggle in local-only clinic mutation or success copy.
    const handler = source.slice(
      source.indexOf("async function handleRegisterClinic"),
      source.indexOf("return (", source.indexOf("async function handleRegisterClinic")),
    );
    expect(handler).toContain("Sign in or create an account to register your clinic.");
    expect(handler).not.toContain("Date.now()");
  });
});

describe("owner onboarding pending upgrade cancellation", () => {
  const source = readSource("src/app/(platform)/onboarding/owner/page.tsx");

  it("posts clear_pending_upgrade to the owner onboarding endpoint", () => {
    const handler = source.slice(
      source.indexOf("async function handleClearPendingUpgrade"),
      source.indexOf("async function handleUpgradeClinicSize"),
    );
    expect(handler).toContain("handleClearPendingUpgrade");
    expect(handler).toContain('fetch("/api/onboarding/owner"');
    expect(handler).toContain('action: "clear_pending_upgrade"');
    expect(handler).toContain('"Content-Type": "application/json"');
    expect(handler).toContain("setSubscription(json.data)");
    expect(handler).toContain("setBusy(true)");
    expect(handler).toContain("setBusy(false)");
  });

  it("wires onClearPendingUpgrade into SubscriptionOptions", () => {
    expect(source).toMatch(
      /<SubscriptionOptions[\s\S]*onClearPendingUpgrade=\{handleClearPendingUpgrade\}[\s\S]*\/>/,
    );
  });
});

describe("login default post-auth redirect", () => {
  const source = readSource("src/app/(platform)/login/page.tsx");

  it("keeps nextPath null when no explicit ?next= is provided", () => {
    expect(source).toContain('const rawNext = params.get("next")');
    expect(source).toMatch(
      /setNextPath\(rawNext \? sanitizeAuthRedirectPath\(rawNext\) : null\)/,
    );
  });

  it("still falls back to clinic lookup / onboarding or explicit next path", () => {
    expect(source).toContain('if (nextPath) {');
    expect(source).toContain('fetch("/api/onboarding/owner"');
    expect(source).toContain('router.push("/onboarding/owner")');
  });
});

describe("AdminShell mobile drawer accessibility", () => {
  const source = readSource("src/components/layouts/AdminShell.tsx");

  it("wires refs to the sidebar and its close button", () => {
    expect(source).toContain("const sidebarRef = React.useRef<HTMLElement>(null)");
    expect(source).toContain("const sidebarCloseBtnRef = React.useRef<HTMLButtonElement>(null)");
    expect(source).toMatch(/<aside\s+ref=\{sidebarRef\}/);
    expect(source).toMatch(/<button\s+ref=\{sidebarCloseBtnRef\}/);
  });

  it("moves focus into the drawer and traps Tab with Escape to close", () => {
    expect(source).toMatch(/sidebarCloseBtnRef\.current\?\.focus\(\)/);
    expect(source).toContain("a[href], button:not([disabled])");
    expect(source).toMatch(/event\.key (?:===|!==) "Tab"/);
    expect(source).toMatch(/event\.key === "Escape"/);
    expect(source).toMatch(/event\.shiftKey/);
    expect(source).toMatch(/trigger\?\.focus\(\)/);
  });

  it("exposes dialog semantics only while the mobile drawer is open", () => {
    expect(source).toMatch(/role=\{mobileOpen \? "dialog" : undefined\}/);
    expect(source).toMatch(/aria-modal=\{mobileOpen \? true : undefined\}/);
    expect(source).toMatch(/aria-label=\{mobileOpen \? "Clinic navigation" : undefined\}/);
  });

  it("keeps menu trigger aria attributes and gives mobile targets 44px height", () => {
    expect(source).toContain('aria-controls="admin-sidebar"');
    expect(source).toContain("aria-expanded={mobileOpen}");
    expect(source).toMatch(/min-h-11[^`"']*lg:min-h-0/);
    expect(source).toContain("min-h-11 items-center justify-between");
  });
});
