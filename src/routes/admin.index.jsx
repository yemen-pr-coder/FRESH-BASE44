import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { adminDashboardStats, adminListOrders } from "@/lib/server-fns";

export const Route = createFileRoute("/admin/")({
  head: () => ({ meta: [{ title: "FRESH — لوحة التحكم" }] }),
  loader: async () => {
    const [stats, ordersPage] = await Promise.all([
      adminDashboardStats(),
      adminListOrders({ data: { page: 1, limit: 5 } }),
    ]);
    return { stats, recentOrders: ordersPage?.items || [] };
  },
  component: lazyRouteComponent(
    () => import("@/components/admin/screens/DashboardScreen"),
    "DashboardScreen",
  ),
});
