import { useState } from "react";
import { createFileRoute, notFound } from "@tanstack/react-router";
import { Heart, ShoppingBag, CheckCircle2, XCircle } from "lucide-react";
import { ProductImage } from "@/components/fresh/ProductImage";
import { getProduct, listStorefrontProducts } from "@/lib/server-fns";
import { useCart } from "@/lib/cartContext";
import { useFavorites } from "@/lib/favoritesContext";
import { formatSar, lineTotalHalalas } from "@/lib/money";
import { SubHeader } from "@/components/fresh/SubHeader";
import { QuantityStepper } from "@/components/fresh/QuantityStepper";
import { ProductGrid } from "@/components/fresh/ProductGrid";
import { SectionHeader } from "@/components/fresh/SectionHeader";
import { StickyActionBar } from "@/components/fresh/StickyActionBar";
import { PageError } from "@/components/fresh/PageError";
import { cn } from "@/lib/utils";
import {
  PUBLIC_CACHE_HEADERS,
  buildBreadcrumbJsonLd,
  buildProductJsonLd,
  buildSeoHead,
} from "@/lib/seo";

const TAG_LABELS = { featured: "مميز", seasonal: "موسمي", popular: "الأكثر طلباً" };

export const Route = createFileRoute("/_fresh/product/$productId")({
  headers: () => PUBLIC_CACHE_HEADERS,
  head: ({ loaderData, params }) => {
    const product = loaderData?.product;
    const path = `/product/${encodeURIComponent(params.productId)}`;
    if (!product) {
      return buildSeoHead({
        title: "FRESH — المنتج غير موجود",
        path,
        noIndex: true,
      });
    }
    const priceLabel = formatSar(product.priceHalalas);
    const description =
      product.description ||
      `اطلب ${product.name} (${product.unitLabel || "طازج"}) بسعر ${priceLabel} من متجر FRESH مع توصيل مبرد والدفع عند الاستلام.`;

    return buildSeoHead({
      title: `${product.name} (${priceLabel}) — FRESH`,
      description,
      path,
      type: "product",
      image: product.image,
      jsonLd: [
        buildProductJsonLd(product),
        buildBreadcrumbJsonLd([
          { name: "الرئيسية", path: "/" },
          { name: "الفئات", path: "/categories" },
          { name: product.name, path },
        ]),
      ],
    });
  },
  loader: async ({ params }) => {
    const [product, products] = await Promise.all([
      getProduct({ data: { id: params.productId } }),
      listStorefrontProducts(),
    ]);
    if (!product) throw notFound();
    return { product, products };
  },
  errorComponent: PageError,
  component: ProductDetailsScreen,
});

const VARIANT_OPTIONS = [
  { key: "kg", label: "كيلو", defaultQty: 1 },
  { key: "half_kg", label: "نصف كجم", defaultQty: 0.5 },
  { key: "box", label: "كرتون", defaultQty: 1 },
];

function ProductDetailsScreen() {
  const { product, products } = Route.useLoaderData();
  const { add } = useCart();
  const { isFav, toggleFav } = useFavorites();
  const [qty, setQty] = useState(product?.step ?? 1);
  const [selectedVariant, setSelectedVariant] = useState("main");

  const variantImages = product?.variantImages || {};
  const availableVariants = VARIANT_OPTIONS.filter((v) => Boolean(variantImages[v.key]));
  const displayImage =
    selectedVariant !== "main" && variantImages[selectedVariant]
      ? variantImages[selectedVariant]
      : product.image;
  const displayProduct = { ...product, image: displayImage };

  const fav = isFav(product.id);
  const related = products
    .filter((p) => p.categoryId === product.categoryId && p.id !== product.id)
    .slice(0, 4);
  const outOfStock = !(product.stock > 0);
  const tags = (product.tags || []).filter((t) => TAG_LABELS[t]);
  const lineTotal = lineTotalHalalas(product.priceHalalas, qty);

  const increase = () => setQty((q) => Math.min(product.stock, q + product.step));
  const decrease = () => setQty((q) => Math.max(product.step, q - product.step));

  const handleVariantPick = (variant) => {
    setSelectedVariant(variant.key);
    if (variant.key === "half_kg" && product.step <= 0.5) {
      setQty(0.5);
    } else if (variant.key === "kg" || variant.key === "box") {
      setQty(Math.max(product.step, 1));
    }
  };

  const addButton = (
    <button
      type="button"
      onClick={() => add(displayProduct, qty)}
      disabled={outOfStock}
      className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-action font-bold text-action-foreground transition active:scale-[0.98] hover:bg-action-hover disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
    >
      <ShoppingBag size={19} aria-hidden="true" />
      {outOfStock ? "غير متوفر" : `أضف إلى السلة — ${formatSar(lineTotal)}`}
    </button>
  );

  return (
    <div className="pb-40 md:pb-8">
      <SubHeader title="تفاصيل المنتج" />

      <div className="grid gap-6 pt-2 md:grid-cols-2 md:gap-10 md:pt-4">
        <div className="relative overflow-hidden rounded-2xl bg-secondary/60">
          <div className="aspect-square">
            <ProductImage
              key={displayImage}
              product={displayProduct}
              loading="eager"
              fetchPriority="high"
              className="h-full w-full object-cover"
            />
          </div>

          <button
            type="button"
            onClick={() => toggleFav(product.id)}
            aria-label={fav ? "إزالة من المفضلة" : "إضافة للمفضلة"}
            aria-pressed={fav}
            className="absolute end-3 top-3 grid h-11 w-11 place-items-center rounded-pill bg-card/90 text-muted-foreground shadow-sm backdrop-blur transition active:scale-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-action"
          >
            <Heart
              size={20}
              className={cn(fav && "fill-accent text-accent")}
              aria-hidden="true"
            />
          </button>

          {outOfStock && (
            <div className="absolute inset-0 grid place-items-center bg-background/65">
              <span className="rounded-pill bg-card px-4 py-1.5 text-sm font-bold text-destructive shadow-sm">
                نفد المخزون
              </span>
            </div>
          )}
        </div>

        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {tags.map((tag) => (
              <span
                key={tag}
                className="rounded-pill bg-secondary px-2.5 py-1 text-2xs font-bold text-secondary-foreground"
              >
                {TAG_LABELS[tag]}
              </span>
            ))}
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-pill px-2.5 py-1 text-2xs font-bold",
                outOfStock
                  ? "bg-destructive-soft text-destructive"
                  : "bg-success-soft text-success"
              )}
            >
              {outOfStock ? (
                <XCircle size={13} aria-hidden="true" />
              ) : (
                <CheckCircle2 size={13} aria-hidden="true" />
              )}
              {outOfStock ? "غير متوفر" : "متوفر"}
            </span>
          </div>

          <div>
            <h1 className="font-heading text-2xl font-bold leading-tight md:text-3xl">
              {product.name}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">{product.unitLabel}</p>
          </div>

          <p className="text-2xl font-bold tabular-nums text-primary">
            {formatSar(product.priceHalalas)}
          </p>

          {product.description && (
            <p className="select-text text-sm leading-relaxed text-muted-foreground">
              {product.description}
            </p>
          )}

          {availableVariants.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold text-muted-foreground">اختر العبوة لمعاينة الصورة:</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedVariant("main")}
                  className={cn(
                    "rounded-xl border px-3 py-1.5 text-xs font-semibold transition",
                    selectedVariant === "main"
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card hover:bg-muted",
                  )}
                >
                  الافتراضي
                </button>
                {availableVariants.map((variant) => (
                  <button
                    key={variant.key}
                    type="button"
                    onClick={() => handleVariantPick(variant)}
                    className={cn(
                      "rounded-xl border px-3 py-1.5 text-xs font-semibold transition",
                      selectedVariant === variant.key
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card hover:bg-muted",
                    )}
                  >
                    {variant.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="fresh-card p-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">الكمية</span>
              <QuantityStepper
                value={qty}
                step={product.step}
                min={product.step}
                onInc={increase}
                onDec={decrease}
              />
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-border pt-3">
              <span className="text-sm text-muted-foreground">إجمالي الكمية</span>
              <span className="font-bold tabular-nums text-primary">{formatSar(lineTotal)}</span>
            </div>
          </div>

          <div className="hidden md:block">{addButton}</div>
        </div>
      </div>

      {related.length > 0 && (
        <section className="mt-8 md:mt-12">
          <SectionHeader title="منتجات مشابهة" />
          <ProductGrid products={related} />
        </section>
      )}

      <StickyActionBar className="md:hidden">{addButton}</StickyActionBar>
    </div>
  );
}