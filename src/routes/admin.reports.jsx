import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { adminGetReports } from "@/lib/server-fns";
import { requirePermissionAccess } from "@/lib/adminGate";
import { PERMISSIONS } from "@/lib/rbac";
import { AdminPageSkeleton } from "@/components/admin/AdminUi";

export const Route = createFileRoute("/admin/reports")({
  head: () => ({ meta: [{ title: "FRESH — التقارير" }] }),
  beforeLoad: requirePermissionAccess(PERMISSIONS.ORDERS_VIEW),
  validateSearch: (search) => {
    const rawDays = Number(search?.days);
    return {
      days: [7, 14, 30, 90].includes(rawDays) ? rawDays : 30,
    };
  },
  loaderDeps: ({ search }) => ({ days: search.days }),
  loader: async ({ deps }) => adminGetReports({ data: { days: deps.days } }),
  pendingComponent: AdminPageSkeleton,
  component: lazyRouteComponent(
    () => import("@/components/admin/screens/ReportsScreen"),
    "ReportsScreen",
  ),
});
