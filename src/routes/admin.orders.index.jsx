import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { adminListOrders } from "@/lib/server-fns";
import { requirePermissionAccess } from "@/lib/adminGate";
import { PERMISSIONS } from "@/lib/rbac";

export const Route = createFileRoute("/admin/orders/")({
  head: () => ({ meta: [{ title: "FRESH — الطلبات" }] }),
  beforeLoad: requirePermissionAccess(PERMISSIONS.ORDERS_VIEW),
  validateSearch: (search) => ({
    page: Math.max(1, Number(search?.page) || 1),
    status: typeof search?.status === "string" && search.status ? search.status : "all",
    q: typeof search?.q === "string" ? search.q : "",
    customer: typeof search?.customer === "string" ? search.customer : "",
  }),
  loaderDeps: ({ search }) => ({
    page: search.page,
    status: search.status,
    q: search.q,
    customer: search.customer,
  }),
  loader: async ({ deps }) => ({
    ordersPage: await adminListOrders({
      data: {
        page: deps.page,
        limit: 20,
        status: deps.status !== "all" ? deps.status : undefined,
        search: deps.q || undefined,
        customerId: deps.customer || undefined,
      },
    }),
  }),
  component: lazyRouteComponent(
    () => import("@/components/admin/screens/OrdersScreen"),
    "OrdersScreen",
  ),
});
