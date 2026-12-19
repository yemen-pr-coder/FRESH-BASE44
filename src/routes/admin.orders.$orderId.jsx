import { createFileRoute, lazyRouteComponent, notFound } from "@tanstack/react-router";
import { adminGetOrder } from "@/lib/server-fns";
import { requirePermissionAccess } from "@/lib/adminGate";
import { PERMISSIONS } from "@/lib/rbac";

export const Route = createFileRoute("/admin/orders/$orderId")({
  head: () => ({ meta: [{ title: "FRESH — تفاصيل الطلب" }] }),
  beforeLoad: requirePermissionAccess(PERMISSIONS.ORDERS_VIEW),
  loader: async ({ params }) => {
    const order = await adminGetOrder({ data: { id: params.orderId } });
    if (!order) throw notFound();
    return { order };
  },
  component: lazyRouteComponent(
    () => import("@/components/admin/screens/OrderDetailScreen"),
    "OrderDetailScreen",
  ),
});
