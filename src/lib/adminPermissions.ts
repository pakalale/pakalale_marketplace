export type AdminSubRole =
  | "super_admin"
  | "finance_admin"
  | "verification_officer"
  | "support_admin";

export type AdminPermission =
  | "dashboard:read"
  | "transactions:read"
  | "transactions:write"
  | "shops:read"
  | "shops:write"
  | "users:read"
  | "users:write"
  | "users:roles"
  | "locations:read"
  | "locations:write"
  | "revenue:read"
  | "revenue:write"
  | "logs:read"
  | "notifications:read"
  | "reports:read"
  | "reports:write"
  | "catalogue:read"
  | "catalogue:write"
  | "broadcasts:send";

export const ADMIN_ROLE_LABELS: Record<AdminSubRole, string> = {
  super_admin: "Super Administrator",
  finance_admin: "Finance Administrator",
  verification_officer: "Verification Officer",
  support_admin: "Support Administrator",
};

const ROLE_PERMISSIONS: Record<AdminSubRole, AdminPermission[]> = {
  super_admin: [
    "dashboard:read",
    "transactions:read",
    "transactions:write",
    "shops:read",
    "shops:write",
    "users:read",
    "users:write",
    "users:roles",
    "locations:read",
    "locations:write",
    "revenue:read",
    "revenue:write",
    "logs:read",
    "notifications:read",
    "reports:read",
    "reports:write",
    "catalogue:read",
    "catalogue:write",
    "broadcasts:send",
  ],
  finance_admin: [
    "dashboard:read",
    "transactions:read",
    "transactions:write",
    "revenue:read",
    "revenue:write",
    "locations:read",
    "logs:read",
    "notifications:read",
  ],
  verification_officer: [
    "dashboard:read",
    "shops:read",
    "shops:write",
    "locations:read",
    "locations:write",
    "users:read",
    "logs:read",
    "notifications:read",
    "reports:read",
    "catalogue:read",
  ],
  support_admin: [
    "dashboard:read",
    "users:read",
    "users:write",
    "transactions:read",
    "shops:read",
    "locations:read",
    "logs:read",
    "notifications:read",
    "reports:read",
    "reports:write",
    "catalogue:read",
  ],
};

export function hasAdminPermission(
  adminRole: AdminSubRole | undefined,
  permission: AdminPermission
): boolean {
  return adminRole ? ROLE_PERMISSIONS[adminRole]?.includes(permission) ?? false : false;
}
