import { hasClinicPermission, type ClinicRole, type Permission } from "./roles";

export interface AdminNavItem {
  label: string;
  hrefSuffix: string;
  requiredPermission: Permission;
}

const ALL_ADMIN_NAV_ITEMS: AdminNavItem[] = [
  { label: "Dashboard", hrefSuffix: "", requiredPermission: "dashboard:read" },
  {
    label: "Appointments",
    hrefSuffix: "/appointments",
    requiredPermission: "appointments:read",
  },
  {
    label: "Patients",
    hrefSuffix: "/patients",
    requiredPermission: "patients:read",
  },
  {
    label: "Dentist Schedule",
    hrefSuffix: "/schedules",
    requiredPermission: "schedule:manage",
  },
  {
    label: "Staff & Codes",
    hrefSuffix: "/staff",
    requiredPermission: "staff:manage",
  },
  {
    label: "Website & Treatments",
    hrefSuffix: "/website",
    requiredPermission: "website:manage",
  },
  {
    label: "Subscription & Billing",
    hrefSuffix: "/billing",
    requiredPermission: "subscription:manage",
  },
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
