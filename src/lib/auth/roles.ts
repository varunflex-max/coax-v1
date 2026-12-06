export const CLINIC_ROLES = [
  "owner",
  "manager",
  "receptionist",
  "dentist",
  "assistant",
  "nurse",
  "hygienist",
] as const;

export type ClinicRole = (typeof CLINIC_ROLES)[number];

export const ALL_COAX_ROLES = [
  ...CLINIC_ROLES,
  "patient",
  "platform_admin",
] as const;

export type CoaxRole = (typeof ALL_COAX_ROLES)[number];

export type Permission =
  | "subscription:manage"
  | "clinic:create_delete"
  | "clinic:settings"
  | "website:manage"
  | "treatments:manage"
  | "staff:manage"
  | "schedule:manage"
  | "schedule:request_leave"
  | "patients:read"
  | "patients:write"
  | "appointments:read"
  | "appointments:write"
  | "clinical_notes:read"
  | "clinical_notes:write"
  | "dashboard:read";

const ROLE_PERMISSIONS: Record<ClinicRole, readonly Permission[]> = {
  owner: [
    "subscription:manage",
    "clinic:create_delete",
    "clinic:settings",
    "website:manage",
    "treatments:manage",
    "staff:manage",
    "schedule:manage",
    "patients:read",
    "patients:write",
    "appointments:read",
    "appointments:write",
    "clinical_notes:read",
    "clinical_notes:write",
    "dashboard:read",
  ],
  manager: [
    "clinic:settings",
    "website:manage",
    "treatments:manage",
    "staff:manage",
    "schedule:manage",
    "patients:read",
    "patients:write",
    "appointments:read",
    "appointments:write",
    "clinical_notes:read",
    "clinical_notes:write",
    "dashboard:read",
  ],
  receptionist: [
    "schedule:manage",
    "patients:read",
    "patients:write",
    "appointments:read",
    "appointments:write",
    "dashboard:read",
  ],
  dentist: [
    "schedule:request_leave",
    "patients:read",
    "patients:write",
    "appointments:read",
    "appointments:write",
    "clinical_notes:read",
    "clinical_notes:write",
    "dashboard:read",
  ],
  assistant: [
    "patients:read",
    "appointments:read",
    "clinical_notes:read",
    "clinical_notes:write",
    "dashboard:read",
  ],
  nurse: [
    "patients:read",
    "appointments:read",
    "clinical_notes:read",
    "clinical_notes:write",
    "dashboard:read",
  ],
  hygienist: [
    "patients:read",
    "appointments:read",
    "clinical_notes:read",
    "clinical_notes:write",
    "dashboard:read",
  ],
};

/**
 * Evaluates whether a set of clinic roles grants the requested permission.
 */
export function hasClinicPermission(
  roles: readonly ClinicRole[],
  permission: Permission,
): boolean {
  return roles.some((role) => ROLE_PERMISSIONS[role]?.includes(permission));
}
