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
import { CoaxLogo } from "@/components/shared/CoaxLogo";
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
  const [scrolled, setScrolled] = React.useState(false);
  const [isDesktopViewport, setIsDesktopViewport] = React.useState(true);

  React.useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const sync = () => setIsDesktopViewport(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  const mobileMenuBtnRef = React.useRef<HTMLButtonElement>(null);
  const sidebarRef = React.useRef<HTMLElement>(null);
  const sidebarCloseBtnRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    if (!mobileOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const trigger = mobileMenuBtnRef.current;
    const sidebar = sidebarRef.current;

    // Move focus into the drawer so keyboard and screen-reader users land
    // inside the dialog instead of behind the scrim.
    sidebarCloseBtnRef.current?.focus();

    function getFocusable(): HTMLElement[] {
      if (!sidebar) return [];
      return Array.from(
        sidebar.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter(
        (el) =>
          el.getAttribute("aria-hidden") !== "true" &&
          el.tabIndex !== -1 &&
          !el.hasAttribute("disabled"),
      );
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMobileOpen(false);
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = getFocusable();
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusable[0]!;
      const last = focusable[focusable.length - 1]!;
      const active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || !sidebar?.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !sidebar?.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
      trigger?.focus();
    };
  }, [mobileOpen]);

  React.useEffect(() => {
    let rafId = 0;
    function update() {
      rafId = 0;
      setScrolled((window.scrollY || window.pageYOffset || 0) > 16);
    }
    function onScroll() {
      if (!rafId) rafId = window.requestAnimationFrame(update);
    }
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  const canManageBilling = hasClinicPermission(
    activeRoles,
    "subscription:manage",
  );

  async function handleSignOut() {
    const supabase = createSupabaseBrowserClient();
    await supabase.auth.signOut();
    router.push("/");
  }

  const navItems = getVisibleAdminNavItems(activeRoles).filter(
    (item) => item.hrefSuffix !== "/settings/security",
  );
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
        <header
          data-scrolled={scrolled ? "true" : "false"}
          className="coax-layer-chrome coax-glass coax-glass-header coax-admin-header sticky top-0 z-30 border-b"
        >
          <div className="flex h-13 items-center gap-2 px-2.5 sm:gap-2.5 sm:px-4">
            <button
              ref={mobileMenuBtnRef}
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
              aria-label="COAX Home"
              className="inline-flex items-center rounded-xl py-1 transition-opacity duration-200 hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary focus-visible:ring-offset-2"
            >
              <CoaxLogo variant="dark" size="sm" priority />
            </Link>

            <span aria-hidden="true" className="hidden h-5 w-px bg-coax-border sm:block" />

            <label className="sr-only" htmlFor="clinic-switcher">
              Active clinic
            </label>
            <select
              id="clinic-switcher"
              value={clinic.slug}
              onChange={(e) => router.push(`/site/${e.target.value}/admin`)}
              className="coax-glass-control h-11 min-w-0 flex-1 rounded-xl border border-coax-border-input/80 px-2.5 text-base font-medium text-coax-text focus:border-coax-primary focus:outline-none focus:ring-2 focus:ring-coax-primary/20 sm:h-9 sm:flex-none sm:max-w-[13.5rem] sm:px-3 sm:text-sm"
            >
              {userClinics.map((c) => (
                <option key={c.id} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>

            <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-2.5">
              <div className="hidden items-center gap-2 rounded-full border border-coax-border bg-coax-bg/80 py-1 pr-3 pl-1 md:flex">
                <span
                  aria-hidden="true"
                  className="flex h-6 w-6 items-center justify-center rounded-full bg-coax-primary-soft text-caption font-bold text-coax-primary-deep"
                >
                  {getInitials(userEmail)}
                </span>
                <span className="max-w-[11rem] truncate text-caption font-medium text-coax-muted">
                  {userEmail}
                </span>
              </div>
              <span className="hidden sm:inline-flex">
                <StatusBadge label={activeRoles.join(", ")} tone="info" />
              </span>
              <Link
                href={`/site/${clinic.slug}`}
                className="coax-arrow-nudge hidden h-9 items-center gap-1.5 rounded-full border border-transparent px-3 text-caption font-medium text-coax-muted transition-colors hover:bg-coax-bg hover:text-coax-text sm:inline-flex"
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
                className="coax-glass-btn inline-flex min-h-11 items-center whitespace-nowrap rounded-full border border-coax-border-input/80 bg-white/75 px-2.5 py-1.5 text-caption font-medium text-coax-text shadow-[inset_0_1px_0_rgba(255,255,255,0.85),0_2px_6px_-2px_rgba(20,28,26,0.06)] hover:bg-white hover:border-coax-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coax-primary sm:min-h-9 sm:px-3.5"
              >
                Sign out
              </button>
            </div>
          </div>
        </header>

        <div className="mx-auto flex max-w-[1360px] gap-0 lg:gap-4 lg:px-4 lg:py-3.5">
          <div
            aria-hidden="true"
            onClick={() => setMobileOpen(false)}
            className={`fixed inset-0 z-30 bg-coax-scrim backdrop-blur-[2px] transition-opacity duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] lg:hidden ${
              mobileOpen ? "opacity-100" : "pointer-events-none opacity-0"
            }`}
          />

          {/* Translucent Deep Forest Teal sidebar rail (#173D38 @ 93% + blur) */}
          <aside
            ref={sidebarRef}
            id="admin-sidebar"
            role={mobileOpen ? "dialog" : undefined}
            aria-modal={mobileOpen ? true : undefined}
            aria-label={mobileOpen ? "Clinic navigation" : undefined}
            aria-hidden={!mobileOpen && !isDesktopViewport ? true : undefined}
            inert={!mobileOpen && !isDesktopViewport ? true : undefined}
            className={`fixed inset-y-0 left-0 z-40 w-68 shadow-2xl transition-transform duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
              mobileOpen ? "translate-x-0" : "-translate-x-full pointer-events-none lg:pointer-events-auto lg:translate-x-0"
            } coax-glass-sidebar shrink-0 border-r px-2.5 py-3.5 text-[#f4f3ee] lg:sticky lg:top-[4.25rem] lg:block lg:h-fit lg:max-h-[calc(100vh-5.25rem)] lg:w-56 lg:overflow-y-auto lg:rounded-2xl lg:border lg:transition-none`}
          >
            <div className="mb-5 flex items-center justify-between px-2 lg:hidden">
              <div className="min-w-0">
                <p className="text-h3 truncate text-[#f4f3ee]">
                  {clinic.name}
                </p>
                <p className="truncate text-caption text-[#f4f3ee]/65">{userEmail}</p>
                <p className="mt-1 inline-flex rounded-full border border-white/20 bg-white/10 px-2 py-0.5 text-caption font-semibold uppercase tracking-wide text-[#c8dcd4]">
                  {activeRoles.join(", ")}
                </p>
              </div>
              <button
                ref={sidebarCloseBtnRef}
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileOpen(false)}
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-[#f4f3ee]/75 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f4f3ee] focus-visible:ring-offset-2 focus-visible:ring-offset-[#173D38]"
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

            <nav aria-label="Clinic admin navigation" className="space-y-4">
              {groupedNav.map((section) => (
                <div key={section.group}>
                  <p className="mb-1.5 px-2.5 text-caption font-semibold uppercase tracking-wider text-[#9cb4ab]/80">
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
                            className={`group relative flex min-h-11 items-center gap-2 rounded-full px-3 py-1.5 text-label font-medium transition-[color,background-color,box-shadow,transform,border-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f4f3ee] focus-visible:ring-offset-2 focus-visible:ring-offset-[#173D38] lg:min-h-0 ${
                              isActive
                                ? "coax-nav-indicator border border-[#9cb4ab]/40 bg-white/12 text-[#f4f3ee] shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_8px_18px_-10px_rgba(0,0,0,0.35)]"
                                : "border border-transparent text-[#f4f3ee]/72 hover:translate-x-0.5 hover:bg-white/8 hover:text-[#f4f3ee]"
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

            <div className="mt-6 space-y-2 border-t border-white/10 pt-4">
              <Link
                href="/settings/security"
                onClick={() => setMobileOpen(false)}
                className="flex min-h-11 items-center rounded-2xl px-3 py-2 text-caption font-medium text-[#f4f3ee]/75 hover:bg-white/8 hover:text-[#f4f3ee] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f4f3ee] focus-visible:ring-offset-2 focus-visible:ring-offset-[#173D38] lg:min-h-0"
              >
                Account security
              </Link>
              <Link
                href={`/site/${clinic.slug}/book`}
                onClick={() => setMobileOpen(false)}
                className="coax-arrow-nudge coax-glass-btn flex min-h-11 items-center justify-between rounded-2xl border border-[#9cb4ab]/28 bg-white/10 px-3.5 py-2.5 text-caption font-semibold text-[#f4f3ee] shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] hover:bg-white/16 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f4f3ee] focus-visible:ring-offset-2 focus-visible:ring-offset-[#173D38] lg:min-h-0"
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
                      className="mt-2 inline-flex min-h-11 items-center font-semibold text-coax-warning underline underline-offset-2 sm:min-h-0"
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
            <div key={pathname} className="coax-dashboard-enter">
              {children}
            </div>
          </main>
        </div>
      </div>
    </ClinicAdminContext.Provider>
  );
}
