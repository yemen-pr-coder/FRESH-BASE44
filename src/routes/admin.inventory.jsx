import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { adminListProducts, adminListStockMovements } from "@/lib/server-fns";

export const Route = createFileRoute("/admin/inventory")({
  head: () => ({ meta: [{ title: "FRESH — المخزون" }] }),
  loader: async () => {
    const [products, movements] = await Promise.all([
      adminListProducts(),
      adminListStockMovements(),
    ]);
    return { products, movements };
  },
  pendingComponent: () => (
    <div className="flex items-center justify-center py-24 text-muted-foreground">
      <Loader2 className="animate-spin" size={20} />
    </div>
  ),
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
