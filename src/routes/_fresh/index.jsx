import { createFileRoute, useRouter } from "@tanstack/react-router";
import { HomeHero } from "@/components/fresh/HomeHero";
import { CategoryTile } from "@/components/fresh/CategoryTile";
import { SectionHeader } from "@/components/fresh/SectionHeader";
import { ProductGrid } from "@/components/fresh/ProductGrid";
import { ProductGridSkeleton } from "@/components/fresh/ProductGridSkeleton";
import { PromoCarousel } from "@/components/fresh/PromoCarousel";
import { StoreNotice } from "@/components/fresh/StoreNotice";
import { PageError } from "@/components/fresh/PageError";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import { RefreshIndicator } from "@/components/fresh/RefreshIndicator";
import {
  listStorefrontProducts,
  listCategories,
  listActivePromotions,
  getStoreSettings,
} from "@/lib/server-fns";

export const Route = createFileRoute("/_fresh/")({
  head: () => ({
    meta: [
      { title: "FRESH — فواكه وخضروات طازجة" },
      {
        name: "description",
        content: "تطبيق FRESH لتوصيل الفواكه والخضروات والورقيات الطازجة في السعودية.",
      },
    ],
  }),
  loader: async () => {
    const [products, categories, promotions, storeSettings] = await Promise.all([
      listStorefrontProducts(),
      listCategories(),
      listActivePromotions(),
      getStoreSettings(),
    ]);
    return { products, categories, promotions, storeSettings };
  },
  pendingComponent: () => (
    <div className="space-y-6 pt-4">
      <div className="h-64 animate-pulse rounded-2xl bg-secondary/60 md:h-80" />
      <ProductGridSkeleton />
    </div>
  ),
  errorComponent: PageError,
  component: HomeScreen,
});

function HomeScreen() {
  const router = useRouter();
  const { products, categories, promotions, storeSettings } = Route.useLoaderData();
  const { pull, refreshing } = usePullToRefresh(async () => {
    await router.invalidate();
  });

  const byTag = (tag) => products.filter((p) => (p.tags || []).includes(tag));
  const featured = byTag("featured");
  const popular = byTag("popular");
  const seasonal = byTag("seasonal");

  const inCategory = (slug) => products.filter((p) => p.categoryId === slug);

  return (
    <div className="space-y-7 pt-4 md:space-y-10 md:pt-6">
      <RefreshIndicator pull={pull} refreshing={refreshing} />

      <HomeHero />

      {categories.length > 0 && (
        <section aria-labelledby="home-categories">
          <div id="home-categories">
            <SectionHeader title="تسوق حسب الفئة" to="/categories" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {categories.map((category) => (
              <CategoryTile
                key={category.id}
                category={category}
                count={inCategory(category.slug).length}
                preview={inCategory(category.slug).slice(0, 3)}
              />
            ))}
          </div>
        </section>
      )}

      <PromoCarousel promotions={promotions} />

      {featured.length > 0 && (
        <section>
          <SectionHeader
            title="مميزة هذا الأسبوع"
            subtitle="اختياراتنا الطازجة"
            to="/categories"
          />
          <ProductGrid products={featured} />
        </section>
      )}

      {popular.length > 0 && (
        <section>
          <SectionHeader title="الأكثر طلباً" subtitle="المفضلة لدى عملائنا" to="/categories" />
          <ProductGrid products={popular} />
        </section>
      )}

      {seasonal.length > 0 && (
        <section>
          <SectionHeader title="موسمي الآن" subtitle="أفضل ما في الموسم" to="/categories" />
          <ProductGrid products={seasonal} />
        </section>
      )}

      <StoreNotice settings={storeSettings} />

      <footer className="border-t border-border pb-2 pt-6 text-center">
        <p className="font-heading text-sm font-extrabold tracking-tight text-primary">FRESH</p>
        <p className="mt-1 text-2xs text-muted-foreground">
          فواكه وخضروات وورقيات طازجة · توصيل داخل الرياض
        </p>
      </footer>
    </div>
  );
}