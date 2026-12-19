// Canonical Role-Based Access Control (RBAC) policy shared across server
// middleware, route gates, and admin UI. Pure & framework-free.

export const LEGACY_ADMIN_ROLES = ["admin", "manager", "staff", "viewer"];

export const ENTERPRISE_ADMIN_ROLES = [
  "system_admin",
  "owner",
  "sales",
  "warehouse",
  "purchasing",
  "accountant",
  "delivery_supervisor",
  "driver",
];

export const ADMIN_ROLES = [
  "system_admin",
  "owner",
  "admin",
  "manager",
  "sales",
  "warehouse",
  "purchasing",
  "accountant",
  "delivery_supervisor",
  "driver",
  "staff",
  "viewer",
];

export const ALL_ROLES = [...ADMIN_ROLES, "customer"];

export const SUPER_ADMIN_ROLES = ["system_admin", "owner", "admin"];

export const PERMISSIONS = {
  PRODUCTS_CREATE: "products.create",
  PRODUCTS_EDIT: "products.edit",
  PRODUCTS_DELETE: "products.delete",
  ORDERS_VIEW: "orders.view",
  ORDERS_MANAGE: "orders.manage",
  INVENTORY_MANAGE: "inventory.manage",
  PURCHASING_MANAGE: "purchasing.manage",
  FINANCE_VIEW: "finance.view",
  DELIVERY_MANAGE: "delivery.manage",
  SETTINGS_EDIT: "settings.edit",
  USERS_MANAGE: "users.manage",
  AUDIT_VIEW: "audit.view",
};

export const ALL_PERMISSIONS = Object.values(PERMISSIONS);

export const ROLE_LABELS = {
  system_admin: "مدير النظام الأعلى",
  owner: "مالك المتجر",
  admin: "مدير النظام",
  manager: "مدير متجر",
  sales: "المبيعات والعروض",
  warehouse: "إدارة المستودع والمخزون",
  purchasing: "المشتريات والتوريد",
  accountant: "المحاسبة والمالية",
  delivery_supervisor: "مشرف التوصيل",
  driver: "مندوب التوصيل",
  staff: "موظف تشغيل",
  viewer: "مراقب (قراءة فقط)",
  customer: "عميل",
};

export const ROLE_PERMISSIONS = {
  system_admin: [...ALL_PERMISSIONS],
  owner: [...ALL_PERMISSIONS],
  admin: [...ALL_PERMISSIONS],
  manager: [
    PERMISSIONS.PRODUCTS_CREATE,
    PERMISSIONS.PRODUCTS_EDIT,
    PERMISSIONS.PRODUCTS_DELETE,
    PERMISSIONS.ORDERS_VIEW,
    PERMISSIONS.ORDERS_MANAGE,
    PERMISSIONS.INVENTORY_MANAGE,
    PERMISSIONS.PURCHASING_MANAGE,
    PERMISSIONS.FINANCE_VIEW,
    PERMISSIONS.DELIVERY_MANAGE,
    PERMISSIONS.SETTINGS_EDIT,
    PERMISSIONS.AUDIT_VIEW,
  ],
  sales: [
    PERMISSIONS.PRODUCTS_EDIT,
    PERMISSIONS.ORDERS_VIEW,
    PERMISSIONS.ORDERS_MANAGE,
  ],
  warehouse: [
    PERMISSIONS.PRODUCTS_EDIT,
    PERMISSIONS.ORDERS_VIEW,
    PERMISSIONS.ORDERS_MANAGE,
    PERMISSIONS.INVENTORY_MANAGE,
  ],
  purchasing: [
    PERMISSIONS.PRODUCTS_CREATE,
    PERMISSIONS.PRODUCTS_EDIT,
    PERMISSIONS.INVENTORY_MANAGE,
    PERMISSIONS.PURCHASING_MANAGE,
  ],
  accountant: [
    PERMISSIONS.ORDERS_VIEW,
    PERMISSIONS.FINANCE_VIEW,
    PERMISSIONS.AUDIT_VIEW,
  ],
  delivery_supervisor: [
    PERMISSIONS.ORDERS_VIEW,
    PERMISSIONS.ORDERS_MANAGE,
    PERMISSIONS.DELIVERY_MANAGE,
  ],
  driver: [
    PERMISSIONS.ORDERS_VIEW,
    PERMISSIONS.DELIVERY_MANAGE,
  ],
  staff: [
    PERMISSIONS.PRODUCTS_EDIT,
    PERMISSIONS.ORDERS_VIEW,
    PERMISSIONS.ORDERS_MANAGE,
    PERMISSIONS.INVENTORY_MANAGE,
  ],
  viewer: [
    PERMISSIONS.ORDERS_VIEW,
  ],
  customer: [],
};

export function normalizeRole(role) {
  const r = String(role || "").trim().toLowerCase();
  return ALL_ROLES.includes(r) ? r : "customer";
}

export function isSuperAdminRole(role) {
  return SUPER_ADMIN_ROLES.includes(normalizeRole(role));
}

export function canAccessAdmin(user) {
  if (!user) return false;
  return ADMIN_ROLES.includes(normalizeRole(user.role));
}

export function getUserPermissions(user) {
  if (!user) return [];
  const role = normalizeRole(user.role);
  return ROLE_PERMISSIONS[role] || [];
}

export function hasPermission(user, permission) {
  if (!user || !permission) return false;
  return getUserPermissions(user).includes(permission);
}

export function hasAnyPermission(user, permissions = []) {
  if (!user || !Array.isArray(permissions) || permissions.length === 0) return false;
  const userPerms = getUserPermissions(user);
  return permissions.some((p) => userPerms.includes(p));
}
