import { Link } from "@tanstack/react-router";
import { ProductImage } from "@/components/fresh/ProductImage";
import { Heart, Plus } from "lucide-react";
import { useCart } from "@/lib/cartContext";
import { useFavorites } from "@/lib/favoritesContext";
import { formatSar } from "@/lib/money";
import { cn } from "@/lib/utils";

const TAG_LABELS = { featured: "مميز", seasonal: "موسمي", popular: "الأكثر طلباً" };

export function ProductCard({ product, eager = false }) {
  const { add } = useCart();
  const { isFav, toggleFav } = useFavorites();
  const fav = isFav(product.id);
  const outOfStock = !(product.stock > 0);
  const tag = (product.tags || []).find((t) => TAG_LABELS[t]);

  return (
    <article className="fresh-card group flex flex-col overflow-hidden transition hover:shadow-md">
      <div className="relative aspect-square overflow-hidden bg-secondary/60">
        <Link
          to={`/product/${product.id}`}
          className="block h-full w-full"
          aria-label={product.name}
        >
          <ProductImage
            product={product}
            loading={eager ? "eager" : "lazy"}
            className="h-full w-full object-cover transition-transform duration-slow group-hover:scale-[1.03]"
          />
        </Link>

        {tag && (
          <span className="pointer-events-none absolute start-2 top-2 rounded-pill bg-brand/90 px-2 py-0.5 text-2xs font-bold text-brand-foreground">
            {TAG_LABELS[tag]}
          </span>
        )}

        <button
          type="button"
          onClick={() => toggleFav(product.id)}
          aria-label={fav ? `إزالة ${product.name} من المفضلة` : `إضافة ${product.name} إلى المفضلة`}
          aria-pressed={fav}
          className="absolute end-2 top-2 grid h-9 w-9 place-items-center rounded-full bg-card/90 text-muted-foreground shadow-xs backdrop-blur transition active:scale-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-action"
        >
          <Heart size={17} className={cn(fav && "fill-accent text-accent")} aria-hidden="true" />
        </button>

        {outOfStock && (
          <div className="absolute inset-0 grid place-items-center bg-background/65 backdrop-blur-[1px]">
            <span className="rounded-pill bg-card px-3 py-1 text-2xs font-bold text-destructive shadow-xs">
              نفد المخزون
            </span>
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-1 p-3">
        <Link to={`/product/${product.id}`} className="min-w-0">
          <h3 className="line-clamp-1 text-sm font-semibold leading-tight transition-colors group-hover:text-action">
            {product.name}
          </h3>
        </Link>
        <p className="text-2xs text-muted-foreground">{product.unitLabel}</p>

        <div className="mt-auto flex items-end justify-between gap-2 pt-2">
          <div className="min-w-0">
            <p className="text-price font-bold text-primary tabular-nums">
              {formatSar(product.priceHalalas)}
            </p>
            <p className="text-2xs text-muted-foreground">لل{product.unitLabel}</p>
          </div>
          <button
            type="button"
            onClick={() => add(product)}
            disabled={outOfStock}
            aria-label={`أضف ${product.name} إلى السلة`}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-pill bg-action text-action-foreground shadow-xs transition hover:bg-action-hover active:scale-95 disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
          >
            <Plus size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
    </article>
  );
}