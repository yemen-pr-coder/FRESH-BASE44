import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { adminListCustomers } from "@/lib/server-fns";
import { requirePermissionAccess } from "@/lib/adminGate";
import { PERMISSIONS } from "@/lib/rbac";
import { AdminPageSkeleton } from "@/components/admin/AdminUi";

export const Route = createFileRoute("/admin/customers")({
  head: () => ({ meta: [{ title: "FRESH — العملاء" }] }),
  beforeLoad: requirePermissionAccess(PERMISSIONS.ORDERS_VIEW),
  loader: async () => ({ customers: await adminListCustomers() }),
  pendingComponent: AdminPageSkeleton,
  component: lazyRouteComponent(
    () => import("@/components/admin/screens/CustomersScreen"),
    "CustomersScreen",
  ),
});
