import { createFileRoute } from "@tanstack/react-router";
import { LayoutGrid } from "lucide-react";
import { listCategories, listStorefrontProducts } from "@/lib/server-fns";
import { SubHeader } from "@/components/fresh/SubHeader";
import { CategoryTile } from "@/components/fresh/CategoryTile";
import { EmptyState } from "@/components/fresh/EmptyState";
import { ProductGridSkeleton } from "@/components/fresh/ProductGridSkeleton";
import { PageError } from "@/components/fresh/PageError";
import { PUBLIC_CACHE_HEADERS, buildBreadcrumbJsonLd, buildSeoHead } from "@/lib/seo";

export const Route = createFileRoute("/_fresh/categories")({
  headers: () => PUBLIC_CACHE_HEADERS,
  head: () =>
    buildSeoHead({
      title: "FRESH — تصفح الفئات الطازجة",
      description: "تصفح جميع أقسام الفواكه والخضروات والتمور والورقيات الطازجة المختارة يومياً في متجر FRESH.",
      path: "/categories",
      jsonLd: buildBreadcrumbJsonLd([
        { name: "الرئيسية", path: "/" },
        { name: "الفئات", path: "/categories" },
      ]),
    }),
  loader: async () => {
    const [categories, products] = await Promise.all([
      listCategories(),
      listStorefrontProducts(),
    ]);
    return { categories, products };
  },
  pendingComponent: () => (
    <div className="pt-4">
      <ProductGridSkeleton count={3} className="sm:grid-cols-2 lg:grid-cols-3" />
    </div>
  ),
  errorComponent: PageError,
  component: CategoriesScreen,
});

function CategoriesScreen() {
  const { categories, products } = Route.useLoaderData();
  const inCategory = (slug) => products.filter((p) => p.categoryId === slug);

  return (
    <div className="pt-2">
      <SubHeader title="الفئات" subtitle="اختر فئة لتصفح منتجاتها" />

      {categories.length === 0 ? (
        <EmptyState
          icon={LayoutGrid}
          title="لا توجد فئات"
          message="لم تُضف أي فئة إلى المتجر بعد."
        />
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((category) => (
            <CategoryTile
              key={category.id}
              category={category}
              count={inCategory(category.slug).length}
              preview={inCategory(category.slug).slice(0, 3)}
            />
          ))}
        </div>
      )}
    </div>
  );
}