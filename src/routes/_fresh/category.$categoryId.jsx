import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Package } from "lucide-react";
import { listCategories, listStorefrontProducts } from "@/lib/server-fns";
import { ProductGrid } from "@/components/fresh/ProductGrid";
import { ProductGridSkeleton } from "@/components/fresh/ProductGridSkeleton";
import { SubHeader } from "@/components/fresh/SubHeader";
import { SortBar } from "@/components/fresh/SortBar";
import { EmptyState } from "@/components/fresh/EmptyState";
import { PageError } from "@/components/fresh/PageError";
import { filterProducts, sortProducts } from "@/lib/catalogSort";
import { PUBLIC_CACHE_HEADERS, buildBreadcrumbJsonLd, buildSeoHead } from "@/lib/seo";

export const Route = createFileRoute("/_fresh/category/$categoryId")({
  headers: () => PUBLIC_CACHE_HEADERS,
  head: ({ loaderData, params }) => {
    const category = (loaderData?.categories || []).find((c) => c.slug === params.categoryId);
    const name = category?.name || params.categoryId;
    const path = `/category/${encodeURIComponent(params.categoryId)}`;
    return buildSeoHead({
      title: `FRESH — ${name} طازجة يومياً`,
      description: `تسوّق قسم ${name} من متجر FRESH: منتجات مختارة يومياً من المزارع بتغليف مبرد وتوصيل سريع في السعودية.`,
      path,
      jsonLd: [
        {
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name,
          description: `منتجات قسم ${name} الطازجة في متجر FRESH`,
        },
        buildBreadcrumbJsonLd([
          { name: "الرئيسية", path: "/" },
          { name: "الفئات", path: "/categories" },
          { name, path },
        ]),
      ],
    });
  },
  loader: async () => {
    const [categories, products] = await Promise.all([
      listCategories(),
      listStorefrontProducts(),
    ]);
    return { categories, products };
  },
  pendingComponent: () => (
    <div className="pt-4">
      <ProductGridSkeleton />
    </div>
  ),
  errorComponent: PageError,
  component: CategoryScreen,
});

function CategoryScreen() {
  const { categoryId } = Route.useParams();
  const { categories, products } = Route.useLoaderData();
  const [sort, setSort] = useState("relevance");
  const [inStockOnly, setInStockOnly] = useState(false);

  const category = categories.find((c) => c.slug === categoryId);
  const total = products.filter((p) => p.categoryId === categoryId).length;

  const items = useMemo(
    () => sortProducts(filterProducts(products, { categoryId, inStockOnly }), sort),
    [products, categoryId, inStockOnly, sort]
  );

  return (
    <div className="pt-2">
      <SubHeader
        title={category?.name ?? "الفئة"}
        subtitle={category ? `${total} منتج في هذه الفئة` : undefined}
      />

      {total === 0 ? (
        <EmptyState
          icon={Package}
          title="لا توجد منتجات"
          message="لا توجد منتجات في هذه الفئة حالياً."
        />
      ) : (
        <div className="mt-3 space-y-4">
          <SortBar
            sort={sort}
            onSort={setSort}
            inStockOnly={inStockOnly}
            onToggleStock={() => setInStockOnly((v) => !v)}
            resultCount={items.length}
          />
          {items.length === 0 ? (
            <EmptyState
              icon={Package}
              title="لا توجد منتجات متوفرة"
              message="كل منتجات هذه الفئة غير متوفرة حالياً. جرّب إلغاء فلتر التوفر."
            />
          ) : (
            <ProductGrid products={items} />
          )}
        </div>
      )}
    </div>
  );
}