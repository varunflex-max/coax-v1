import { hasClinicPermission, type ClinicRole, type Permission } from "./roles";

export type AdminNavGroup = "Overview" | "Front desk" | "Clinic setup" | "Account";

export interface AdminNavItem {
  label: string;
  hrefSuffix: string;
  requiredPermission: Permission;
  group: AdminNavGroup;
}

const ALL_ADMIN_NAV_ITEMS: AdminNavItem[] = [
  {
    label: "Dashboard",
    hrefSuffix: "",
    requiredPermission: "dashboard:read",
    group: "Overview",
  },
  {
    label: "Appointments",
    hrefSuffix: "/appointments",
    requiredPermission: "appointments:read",
    group: "Front desk",
  },
  {
    label: "Patients",
    hrefSuffix: "/patients",
    requiredPermission: "patients:read",
    group: "Front desk",
  },
  {
    label: "Dentist Schedule",
    hrefSuffix: "/schedules",
    requiredPermission: "schedule:manage",
    group: "Front desk",
  },
  {
    label: "Staff & Codes",
    hrefSuffix: "/staff",
    requiredPermission: "staff:manage",
    group: "Clinic setup",
  },
  {
    label: "Website & Treatments",
    hrefSuffix: "/website",
    requiredPermission: "website:manage",
    group: "Clinic setup",
  },
  {
    label: "Verification",
    hrefSuffix: "/verification",
    requiredPermission: "clinic:settings",
    group: "Clinic setup",
  },
  {
    label: "Subscription & Billing",
    hrefSuffix: "/billing",
    requiredPermission: "subscription:manage",
    group: "Account",
  },
  {
    label: "Account Security",
    hrefSuffix: "/settings/security",
    requiredPermission: "subscription:manage",
    group: "Account",
  },
];

/** Fixed render order for sidebar sections. */
export const ADMIN_NAV_GROUP_ORDER: readonly AdminNavGroup[] = [
  "Overview",
  "Front desk",
  "Clinic setup",
  "Account",
];

/**
 * Returns sidebar navigation items permitted for the active clinic roles.
 * Dentists also see Dentist Schedule via `schedule:request_leave`.
 */
export function getVisibleAdminNavItems(roles: readonly ClinicRole[]) {
  return ALL_ADMIN_NAV_ITEMS.filter((item) => {
    if (
      item.hrefSuffix === "/schedules" &&
      roles.includes("dentist")
    ) {
      return true;
    }
    return hasClinicPermission(roles, item.requiredPermission);
  });
}

/**
 * Restricts post-authentication redirects to safe internal relative paths.
 * Blocks protocol-relative (`//evil.com`), backslash (`/\evil.com`), and external URLs.
 */
export function sanitizeAuthRedirectPath(
  next: string | null | undefined,
): string {
  if (!next || typeof next !== "string") return "/";
  const trimmed = next.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return "/";
  }
  try {
    const parsed = new URL(trimmed, "http://localhost");
    if (parsed.origin !== "http://localhost") return "/";
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return "/";
  }
}
