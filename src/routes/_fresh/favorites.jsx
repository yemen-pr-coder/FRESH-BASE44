import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { Heart } from "lucide-react";
import { useFavorites } from "@/lib/favoritesContext";
import { listStorefrontProducts } from "@/lib/server-fns";
import { ProductGrid } from "@/components/fresh/ProductGrid";
import { ProductGridSkeleton } from "@/components/fresh/ProductGridSkeleton";
import { SubHeader } from "@/components/fresh/SubHeader";
import { EmptyState } from "@/components/fresh/EmptyState";
import { PageError } from "@/components/fresh/PageError";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import { RefreshIndicator } from "@/components/fresh/RefreshIndicator";

export const Route = createFileRoute("/_fresh/favorites")({
  ssr: false,
  head: () => ({
    meta: [{ title: "FRESH — المفضلة" }, { name: "robots", content: "noindex, nofollow" }],
  }),
  loader: async () => ({ products: await listStorefrontProducts() }),
  pendingComponent: () => (
    <div className="pt-4">
      <ProductGridSkeleton />
    </div>
  ),
  errorComponent: PageError,
  component: FavoritesScreen,
});

function FavoritesScreen() {
  const router = useRouter();
  const { favIds } = useFavorites();
  const { products } = Route.useLoaderData();
  const favSet = new Set(favIds);
  const items = products.filter((p) => favSet.has(p.id));
  const { pull, refreshing } = usePullToRefresh(async () => {
    await router.invalidate();
  });

  return (
    <div className="pt-2">
      <SubHeader title="المفضلة" subtitle={`${items.length} منتج محفوظ`} />
      <RefreshIndicator pull={pull} refreshing={refreshing} />

      {items.length === 0 ? (
        <EmptyState
          icon={Heart}
          title="لا توجد منتجات مفضلة"
          message="اضغط على القلب في أي منتج لإضافته إلى مفضلتك."
          action={
            <Link
              to="/categories"
              className="mt-2 inline-grid h-11 place-items-center rounded-pill bg-action px-6 font-bold text-action-foreground"
            >
              تصفح المنتجات
            </Link>
          }
        />
      ) : (
        <div className="mt-3">
          <ProductGrid products={items} />
        </div>
      )}
    </div>
  );
}