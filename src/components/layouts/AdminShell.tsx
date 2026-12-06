"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ClinicRole } from "@/lib/auth/roles";
import { getVisibleAdminNavItems } from "@/lib/auth/navigation";
import { StatusBadge } from "@/components/ui/Primitives";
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
  children,
}: {
  clinic: ClinicSummaryItem;
  userClinics: ClinicSummaryItem[];
  activeRoles: ClinicRole[];
  userEmail: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = React.useState(false);

  const navItems = getVisibleAdminNavItems(activeRoles);
  const basePath = `/site/${clinic.slug}/admin`;

  return (
    <ClinicAdminContext.Provider value={{ clinic, activeRoles, userEmail }}>
      <div className="min-h-screen bg-slate-50">
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex items-center gap-3">
              <button
                type="button"
                aria-label="Toggle navigation menu"
                onClick={() => setMobileOpen((v) => !v)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-300 text-slate-700 lg:hidden"
              >
                ☰
              </button>
              <Link href="/" className="text-lg font-bold text-teal-700">
                COAX
              </Link>
              <label className="sr-only" htmlFor="clinic-switcher">
                Active Clinic
              </label>
              <select
                id="clinic-switcher"
                value={clinic.slug}
                onChange={(e) => router.push(`/site/${e.target.value}/admin`)}
                className="h-9 rounded-md border border-slate-300 bg-white px-2.5 text-sm font-medium text-slate-900"
              >
                {userClinics.map((c) => (
                  <option key={c.id} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs text-slate-600">{userEmail}</span>
              <StatusBadge
                label={`Role: ${activeRoles.join(", ")}`}
                tone="info"
              />
              <Link
                href={`/site/${clinic.slug}`}
                className="text-xs font-medium text-teal-700 hover:underline"
              >
                Public Site ↗
              </Link>
            </div>
          </div>
        </header>

        <div className="mx-auto flex max-w-7xl">
          <aside
            className={`${
              mobileOpen ? "block" : "hidden"
            } w-60 shrink-0 border-r border-slate-200 bg-white p-4 lg:block`}
          >
            <nav aria-label="Clinic admin navigation" className="space-y-1">
              {navItems.map((item) => {
                const href = `${basePath}${item.hrefSuffix}`;
                const isActive =
                  item.hrefSuffix === ""
                    ? pathname === basePath
                    : pathname.startsWith(href);
                return (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => setMobileOpen(false)}
                    className={`block rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                      isActive
                        ? "bg-teal-50 text-teal-800"
                        : "text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </aside>

          <main className="min-w-0 flex-1 p-6">{children}</main>
        </div>
      </div>
    </ClinicAdminContext.Provider>
  );
}
