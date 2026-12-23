import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { adminListInventoryOverview } from "@/lib/server-fns";
import { AdminPageSkeleton } from "@/components/admin/AdminUi";

export const Route = createFileRoute("/admin/inventory")({
  head: () => ({ meta: [{ title: "FRESH — المخزون" }] }),
  validateSearch: (search) => ({
    page: Math.max(1, Number(search?.page) || 1),
    type: typeof search?.type === "string" && search.type ? search.type : "all",
  }),
  loaderDeps: ({ search }) => ({
    page: search.page,
    type: search.type,
  }),
  loader: async ({ deps }) =>
    adminListInventoryOverview({
      data: {
        page: deps.page,
        limit: 20,
        type: deps.type !== "all" ? deps.type : undefined,
      },
    }),
  pendingComponent: AdminPageSkeleton,
  errorComponent: ({ error }) => (
    <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
      تعذر تحميل بيانات المخزون. {error?.message || ""}
    </div>
  ),
  component: lazyRouteComponent(
    () => import("@/components/admin/screens/InventoryScreen"),
    "InventoryScreen",
  ),
});
