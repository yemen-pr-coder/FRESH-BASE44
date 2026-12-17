import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Search, X } from "lucide-react";
import { listCategories, listStorefrontProducts } from "@/lib/server-fns";
import { ProductGrid } from "@/components/fresh/ProductGrid";
import { ProductGridSkeleton } from "@/components/fresh/ProductGridSkeleton";
import { SubHeader } from "@/components/fresh/SubHeader";
import { SortBar } from "@/components/fresh/SortBar";
import { EmptyState } from "@/components/fresh/EmptyState";
import { PageError } from "@/components/fresh/PageError";
import { filterProducts, sortProducts } from "@/lib/catalogSort";
import { buildSeoHead } from "@/lib/seo";

export const Route = createFileRoute("/_fresh/search")({
  head: ({ match }) => {
    const q = match?.search?.q;
    return buildSeoHead({
      title: q ? `FRESH — نتائج البحث: ${q}` : "FRESH — البحث في المنتجات الطازجة",
      description: "ابحث في تشكيلة متجر FRESH من الفواكه والخضروات والتمور والورقيات الطازجة.",
      path: "/search",
      noIndex: Boolean(q),
    });
  },
  validateSearch: (search) => ({
    q: typeof search.q === "string" && search.q ? search.q : undefined,
  }),
  loader: async () => {
    const [products, categories] = await Promise.all([
      listStorefrontProducts(),
      listCategories(),
    ]);
    return { products, categories };
  },
  pendingComponent: () => (
    <div className="pt-4">
      <ProductGridSkeleton />
    </div>
  ),
  errorComponent: PageError,
  component: SearchScreen,
});

function SearchScreen() {
  const { products, categories } = Route.useLoaderData();
  const { q } = Route.useSearch();
  const navigate = useNavigate();
  const [value, setValue] = useState(q ?? "");
  const [sort, setSort] = useState("relevance");
  const [inStockOnly, setInStockOnly] = useState(false);

  // A new query in the URL (header search, back button) fills the field.
  useEffect(() => {
    setValue(q ?? "");
  }, [q]);

  const trimmed = value.trim();
  const results = useMemo(
    () => sortProducts(filterProducts(products, { query: trimmed, inStockOnly }), sort),
    [products, trimmed, inStockOnly, sort]
  );

  const submit = (event) => {
    event.preventDefault();
    navigate({
      to: "/search",
      search: trimmed ? { q: trimmed } : {},
      replace: true,
    });
  };

  return (
    <div className="pt-2">
      <SubHeader title="بحث" subtitle="ابحث بالاسم أو الوصف" />

      <form onSubmit={submit} role="search" className="relative mt-2 flex items-center">
        <Search
          size={18}
          className="pointer-events-none absolute start-4 text-muted-foreground"
          aria-hidden="true"
        />
        <input
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="ابحث عن فواكه وخضروات..."
          aria-label="حقل البحث"
          className="h-12 w-full rounded-pill border border-border bg-card pe-11 ps-11 text-sm text-foreground placeholder:text-muted-foreground focus:border-action focus:outline-none focus:ring-2 focus:ring-action/25"
        />
        {value && (
          <button
            type="button"
            onClick={() => setValue("")}
            aria-label="مسح البحث"
            className="absolute end-1.5 grid h-9 w-9 place-items-center rounded-pill text-muted-foreground transition hover:bg-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-action"
          >
            <X size={17} aria-hidden="true" />
          </button>
        )}
      </form>

      {categories.length > 0 && (
        <div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0">
          {categories.map((category) => (
            <Link
              key={category.id}
              to={`/category/${category.slug}`}
              className="shrink-0 rounded-pill border border-border bg-card px-3 py-1.5 text-2xs font-semibold text-muted-foreground transition hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-action"
            >
              <span aria-hidden="true">{category.emoji}</span> {category.name}
            </Link>
          ))}
        </div>
      )}

      <div className="mt-5">
        {trimmed === "" ? (
          <EmptyState
            icon={Search}
            title="ابحث عن منتجاتك المفضلة"
            message="اكتب اسم الفاكهة أو الخضار للبحث في المنتجات."
          />
        ) : results.length === 0 ? (
          <EmptyState
            icon={Search}
            title="لا توجد نتائج"
            message={`لم نجد نتائج لـ "${trimmed}". جرّب كلمة أخرى أو تصفح الفئات.`}
          />
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              نتائج البحث عن{" "}
              <span className="font-semibold text-foreground">"{trimmed}"</span>
            </p>
            <SortBar
              sort={sort}
              onSort={setSort}
              inStockOnly={inStockOnly}
              onToggleStock={() => setInStockOnly((v) => !v)}
              resultCount={results.length}
            />
            <ProductGrid products={results} />
          </div>
        )}
      </div>
    </div>
  );
}