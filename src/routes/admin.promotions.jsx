import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { adminListPromotions } from "@/lib/server-fns";

export const Route = createFileRoute("/admin/promotions")({
  head: () => ({ meta: [{ title: "FRESH — العروض" }] }),
  loader: async () => ({ promotions: await adminListPromotions() }),
  component: lazyRouteComponent(
    () => import("@/components/admin/screens/PromotionsScreen"),
    "PromotionsScreen",
  ),
});
