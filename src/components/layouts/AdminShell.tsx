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
        <header className="sticky top-0 z-30 border-b border-coax-border bg-coax-surface">
          <div className="flex h-14 items-center gap-3 px-4 sm:px-6">
            <button
              type="button"
              aria-label="Open navigation menu"
              aria-expanded={mobileOpen}
              aria-controls="admin-sidebar"
              onClick={() => setMobileOpen(true)}
              className="inline-flex h-11 w-11 items-center justify-center rounded-md border border-coax-border-input text-coax-text hover:bg-coax-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary lg:hidden"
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
              className="text-base font-semibold tracking-tight text-coax-primary"
            >
              COAX
            </Link>

            <span aria-hidden="true" className="h-5 w-px bg-coax-border" />

            <label className="sr-only" htmlFor="clinic-switcher">
              Active clinic
            </label>
            <select
              id="clinic-switcher"
              value={clinic.slug}
              onChange={(e) => router.push(`/site/${e.target.value}/admin`)}
              className="h-11 max-w-[12rem] rounded-md border border-coax-border-input bg-coax-surface px-2.5 text-sm font-medium text-coax-text focus:outline-none focus:ring-2 focus:ring-coax-primary sm:h-9"
            >
              {userClinics.map((c) => (
                <option key={c.id} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>

            <div className="ml-auto flex items-center gap-2 sm:gap-3">
              <span className="hidden max-w-[14rem] truncate text-xs text-coax-muted md:inline">
                {userEmail}
              </span>
              <StatusBadge
                label={activeRoles.join(", ")}
                tone="neutral"
              />
              <Link
                href={`/site/${clinic.slug}`}
                className="hidden rounded-md px-2.5 py-1.5 text-xs font-medium text-coax-text hover:bg-coax-bg sm:inline-flex"
              >
                View site
              </Link>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex min-h-11 items-center rounded-md border border-coax-border-input px-2.5 py-1.5 text-xs font-medium text-coax-text hover:bg-coax-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary sm:min-h-0"
              >
                Sign out
              </button>
            </div>
          </div>
        </header>

        <div className="mx-auto flex max-w-7xl">
          {mobileOpen && (
            <div
              aria-hidden="true"
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 z-30 bg-coax-scrim lg:hidden"
            />
          )}
          <aside
            id="admin-sidebar"
            className={`${
              mobileOpen
                ? "animate-coax-slide-in-left fixed inset-y-0 left-0 z-40 block w-64 shadow-xl"
                : "hidden"
            } shrink-0 border-r border-coax-border bg-coax-surface px-3 py-4 lg:static lg:block lg:w-60`}
          >
            <div className="mb-3 flex items-center justify-between px-1 lg:hidden">
              <span className="text-sm font-semibold text-coax-text">Menu</span>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileOpen(false)}
                className="inline-flex h-11 w-11 items-center justify-center rounded-md text-coax-muted hover:bg-coax-bg"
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

            <nav aria-label="Clinic admin navigation" className="space-y-5">
              {groupedNav.map((section) => (
                <div key={section.group}>
                  <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wide text-coax-subtle">
                    {section.group}
                  </p>
                  <ul className="space-y-0.5">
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
                            className={`block rounded-md px-3 py-2.5 text-sm font-medium transition-colors sm:py-2 ${
                              isActive
                                ? "bg-coax-primary-tint text-coax-primary"
                                : "text-coax-muted hover:bg-coax-bg"
                            }`}
                          >
                            {item.label}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </nav>
          </aside>

          <main className="min-w-0 flex-1 px-4 py-5 sm:px-6 sm:py-6">
            {lockCopy && (
              <div className="mb-4">
                <Alert tone="warning" title={lockCopy.title}>
                  <p>{lockCopy.body}</p>
                  {canManageBilling ? (
                    <Link
                      href={`${basePath}/billing`}
                      className="mt-2 inline-block font-semibold text-amber-900 underline underline-offset-2"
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
            {children}
          </main>
        </div>
      </div>
    </ClinicAdminContext.Provider>
  );
}
