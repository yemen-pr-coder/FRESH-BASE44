import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { adminListProducts, adminListPromotions } from "@/lib/server-fns";

export const Route = createFileRoute("/admin/promotions")({
  head: () => ({ meta: [{ title: "FRESH — العروض" }] }),
  loader: async () => {
    const [promotions, products] = await Promise.all([
      adminListPromotions(),
      adminListProducts(),
    ]);
    return { promotions, products };
  },
  component: lazyRouteComponent(
    () => import("@/components/admin/screens/PromotionsScreen"),
    "PromotionsScreen",
  ),
});
