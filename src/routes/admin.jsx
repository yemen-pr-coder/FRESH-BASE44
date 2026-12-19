import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { requireAdminAccess, AdminGateError } from "@/lib/adminGate";

export const Route = createFileRoute("/admin")({
  ssr: false,
  head: () => ({
    meta: [{ title: "FRESH — لوحة الإدارة" }, { name: "robots", content: "noindex, nofollow" }],
  }),
  beforeLoad: async (ctx) => {
    if (ctx.location.pathname === "/admin/setup") return {};
    return requireAdminAccess(ctx);
  },
  errorComponent: AdminGateError,
  component: lazyRouteComponent(
    () => import("@/components/admin/screens/AdminRouteShell"),
    "AdminRouteShell",
  ),
});
