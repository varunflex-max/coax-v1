"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { hasClinicPermission, type ClinicRole } from "@/lib/auth/roles";
import {
  ADMIN_NAV_GROUP_ORDER,
  getVisibleAdminNavItems,
} from "@/lib/auth/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { Alert, StatusBadge } from "@/components/ui/Primitives";
import {
  describeSubscriptionLock,
  type SubscriptionLockReason,
} from "@/modules/subscriptions/status";
import type { ClinicSummaryItem } from "@/server/authorization/page-context";

interface ClinicAdminContextValue {
  clinic: ClinicSummaryItem;
  activeRoles: ClinicRole[];
  userEmail: string;
}

const ClinicAdminContext = React.createContext<ClinicAdminContextValue | null>(
  null,
);

export function useClinicAdminContext(): ClinicAdminContextValue {
  const ctx = React.useContext(ClinicAdminContext);
  if (!ctx) {
    throw new Error(
      "useClinicAdminContext must be used inside authenticated AdminShell.",
    );
  }
  return ctx;
}

function getInitials(email: string): string {
  const local = email.split("@")[0] ?? "U";
  const parts = local.split(/[._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return local.slice(0, 2).toUpperCase();
}

function NavIcon({ label }: { label: string }) {
  const lower = label.toLowerCase();
  const common = {
    "aria-hidden": true as const,
    className: "h-4 w-4 shrink-0",
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.85,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };

  if (lower.includes("appointment")) {
    return (
      <svg {...common}>
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <path d="M16 2v4M8 2v4M3 10h18" />
      </svg>
    );
  }
  if (lower.includes("patient")) {
    return (
      <svg {...common}>
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    );
  }
  if (lower.includes("schedule")) {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </svg>
    );
  }
  if (lower.includes("staff")) {
    return (
      <svg {...common}>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1" />
      </svg>
    );
  }
  if (lower.includes("billing")) {
    return (
      <svg {...common}>
        <rect x="2" y="5" width="20" height="14" rx="2" />
        <path d="M2 10h20" />
      </svg>
    );
  }
  if (lower.includes("website") || lower.includes("site")) {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
      </svg>
    );
  }
  if (lower.includes("verif")) {
    return (
      <svg {...common}>
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        <path d="M9 12l2 2 4-4" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </svg>
  );
}

export function AdminShell({
  clinic,
  userClinics,
  activeRoles,
  userEmail,
  subscriptionIssue = null,
  children,
}: {
  clinic: ClinicSummaryItem;
  userClinics: ClinicSummaryItem[];
  activeRoles: ClinicRole[];
  userEmail: string;
  subscriptionIssue?: SubscriptionLockReason | null;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = React.useState(false);

  const canManageBilling = hasClinicPermission(
    activeRoles,
    "subscription:manage",
  );

  // Close the mobile drawer on Escape so keyboard users are never trapped.
  React.useEffect(() => {
    if (!mobileOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setMobileOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  async function handleSignOut() {
    const supabase = createSupabaseBrowserClient();
    await supabase.auth.signOut();
    router.push("/");
  }

  const navItems = getVisibleAdminNavItems(activeRoles);
  const basePath = `/site/${clinic.slug}/admin`;

  const groupedNav = ADMIN_NAV_GROUP_ORDER.map((group) => ({
    group,
    items: navItems.filter((item) => item.group === group),
  })).filter((section) => section.items.length > 0);

  const lockCopy = subscriptionIssue
    ? describeSubscriptionLock(subscriptionIssue)
    : null;

  return (
    <ClinicAdminContext.Provider value={{ clinic, activeRoles, userEmail }}>
      <div className="min-h-screen bg-coax-bg">
        <header className="coax-layer-chrome coax-glass sticky top-0 z-30 border-b border-coax-border/80">
          <div className="flex h-16 items-center gap-3 px-4 sm:px-6">
            <button
              type="button"
              aria-label="Open navigation menu"
              aria-expanded={mobileOpen}
              aria-controls="admin-sidebar"
              onClick={() => setMobileOpen(true)}
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-coax-border-input bg-coax-surface text-coax-text shadow-2xs transition-colors hover:bg-coax-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary lg:hidden"
            >
              <svg
                aria-hidden="true"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              >
                <path d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>

            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-xl text-base font-bold tracking-tight text-coax-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary focus-visible:ring-offset-2"
            >
              <span
                aria-hidden="true"
                className="flex h-8 w-8 items-center justify-center rounded-xl bg-coax-primary text-white shadow-xs transition-transform duration-150 hover:scale-105"
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                >
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </span>
              <span className="hidden sm:inline">COAX</span>
            </Link>

            <span aria-hidden="true" className="h-5 w-px bg-coax-border" />

            <label className="sr-only" htmlFor="clinic-switcher">
              Active clinic
            </label>
            <select
              id="clinic-switcher"
              value={clinic.slug}
              onChange={(e) => router.push(`/site/${e.target.value}/admin`)}
              className="h-11 max-w-[13.5rem] rounded-xl border border-coax-border-input bg-coax-surface px-3 text-sm font-medium text-coax-text shadow-2xs transition-colors hover:border-coax-border-strong focus:border-coax-primary focus:outline-none focus:ring-2 focus:ring-coax-primary/20 sm:h-9"
            >
              {userClinics.map((c) => (
                <option key={c.id} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>

            <div className="ml-auto flex items-center gap-2 sm:gap-2.5">
              <div className="hidden items-center gap-2 rounded-full border border-coax-border bg-coax-bg/80 py-1 pr-3 pl-1 md:flex">
                <span
                  aria-hidden="true"
                  className="flex h-6 w-6 items-center justify-center rounded-full bg-coax-primary-soft text-[11px] font-bold text-coax-primary-deep"
                >
                  {getInitials(userEmail)}
                </span>
                <span className="max-w-[11rem] truncate text-xs font-medium text-coax-muted">
                  {userEmail}
                </span>
              </div>
              <StatusBadge label={activeRoles.join(", ")} tone="info" />
              <Link
                href={`/site/${clinic.slug}`}
                className="coax-arrow-nudge hidden h-9 items-center gap-1.5 rounded-full border border-transparent px-3 text-xs font-medium text-coax-muted transition-colors hover:bg-coax-bg hover:text-coax-text sm:inline-flex"
              >
                <span>View site</span>
                <svg
                  aria-hidden="true"
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M7 17L17 7M7 7h10v10" />
                </svg>
              </Link>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex min-h-11 items-center rounded-full border border-coax-border-input bg-coax-surface px-3.5 py-1.5 text-xs font-medium text-coax-text shadow-2xs transition-[background-color,border-color,transform] duration-150 hover:bg-coax-bg hover:border-coax-border-strong active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary sm:min-h-9"
              >
                Sign out
              </button>
            </div>
          </div>
        </header>

        <div className="mx-auto flex max-w-[1440px] gap-0 lg:gap-6 lg:px-5 lg:py-5">
          {mobileOpen && (
            <div
              aria-hidden="true"
              onClick={() => setMobileOpen(false)}
              className="animate-coax-fade-in fixed inset-0 z-30 bg-coax-scrim backdrop-blur-[2px] lg:hidden"
            />
          )}

          {/* Translucent Deep Forest Teal sidebar rail (#173D38 @ 93% + blur) */}
          <aside
            id="admin-sidebar"
            className={`${
              mobileOpen
                ? "animate-coax-slide-in-left fixed inset-y-0 left-0 z-40 block w-68 shadow-2xl"
                : "hidden"
            } coax-glass-sidebar shrink-0 border-r px-3.5 py-5 text-[#f4f3ee] lg:sticky lg:top-[5.25rem] lg:block lg:h-fit lg:max-h-[calc(100vh-6.5rem)] lg:w-64 lg:overflow-y-auto lg:rounded-3xl lg:border`}
          >
            <div className="mb-5 flex items-center justify-between px-2 lg:hidden">
              <div className="min-w-0">
                <p className="font-display truncate text-sm font-semibold text-[#f4f3ee]">
                  {clinic.name}
                </p>
                <p className="truncate text-xs text-[#f4f3ee]/65">{userEmail}</p>
              </div>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileOpen(false)}
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-[#f4f3ee]/75 hover:bg-white/10 hover:text-white"
              >
                <svg
                  aria-hidden="true"
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                >
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </div>

            <nav aria-label="Clinic admin navigation" className="space-y-6">
              {groupedNav.map((section) => (
                <div key={section.group}>
                  <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9cb4ab]/80">
                    {section.group}
                  </p>
                  <ul className="space-y-1">
                    {section.items.map((item) => {
                      const href = `${basePath}${item.hrefSuffix}`;
                      const isActive =
                        item.hrefSuffix === ""
                          ? pathname === basePath
                          : pathname.startsWith(href);
                      return (
                        <li key={href}>
                          <Link
                            href={href}
                            onClick={() => setMobileOpen(false)}
                            aria-current={isActive ? "page" : undefined}
                            className={`group relative flex items-center gap-2.5 rounded-full px-3.5 py-2.5 text-sm font-medium transition-[color,background-color,box-shadow,transform] duration-300 sm:py-2 ${
                              isActive
                                ? "coax-nav-indicator border border-[#9cb4ab]/35 bg-[#214a43] text-[#f4f3ee] shadow-xs"
                                : "text-[#f4f3ee]/72 hover:bg-white/8 hover:text-[#f4f3ee]"
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              className={isActive ? "text-[#9cb4ab]" : "opacity-80"}
                            >
                              <NavIcon label={item.label} />
                            </span>
                            <span className="truncate">{item.label}</span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </nav>

            <div className="mt-6 border-t border-white/10 pt-4">
              <Link
                href={`/site/${clinic.slug}/book`}
                onClick={() => setMobileOpen(false)}
                className="coax-arrow-nudge flex items-center justify-between rounded-2xl border border-[#9cb4ab]/25 bg-[#214a43]/90 px-3.5 py-2.5 text-xs font-semibold text-[#f4f3ee] transition-colors duration-300 hover:bg-[#2a5c53]"
              >
                <span>Public booking link</span>
                <svg
                  aria-hidden="true"
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M7 17L17 7M8 7h9v9" />
                </svg>
              </Link>
            </div>
          </aside>

          <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-0 lg:py-0">
            {lockCopy && (
              <div className="mb-6">
                <Alert tone="warning" title={lockCopy.title}>
                  <p>{lockCopy.body}</p>
                  {canManageBilling ? (
                    <Link
                      href={`${basePath}/billing`}
                      className="mt-2 inline-block font-semibold text-coax-warning underline underline-offset-2"
                    >
                      Review plans and renew
                    </Link>
                  ) : (
                    <p className="mt-1 text-xs">
                      Ask your clinic owner to renew the subscription.
                    </p>
                  )}
                </Alert>
              </div>
            )}
            <div key={pathname} className="coax-layer-panel coax-delay-1">
              {children}
            </div>
          </main>
        </div>
      </div>
    </ClinicAdminContext.Provider>
  );
}
