import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ProductImage } from "@/components/fresh/ProductImage";
import { Check, Heart, Plus } from "lucide-react";
import { useCart } from "@/lib/cartContext";
import { useFavorites } from "@/lib/favoritesContext";
import { useCardTilt } from "@/lib/useCardTilt";
import { formatSar } from "@/lib/money";
import { cn } from "@/lib/utils";

const TAG_LABELS = { featured: "مميز", seasonal: "موسمي", popular: "الأكثر طلباً" };

export function ProductCard({ product, eager = false }) {
  const { add } = useCart();
  const { isFav, toggleFav } = useFavorites();
  const [justAdded, setJustAdded] = useState(false);
  const { ref, onPointerMove, onPointerLeave } = useCardTilt(4);
  const fav = isFav(product.id);
  const outOfStock = !(product.stock > 0);
  const tag = (product.tags || []).find((t) => TAG_LABELS[t]);

  const handleAdd = () => {
    if (outOfStock) return;
    add(product);
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 850);
  };

  return (
    <div className="fresh-card-stage h-full">
      <article
        ref={ref}
        onPointerMove={onPointerMove}
        onPointerLeave={onPointerLeave}
        className="fresh-card fresh-card-3d group flex h-full flex-col overflow-hidden"
      >
        <div className="fresh-card-3d-media relative aspect-square overflow-hidden bg-muted/60">
          <Link
            to={`/product/${product.id}`}
            className="block h-full w-full"
            aria-label={product.name}
          >
            <ProductImage
              product={product}
              loading={eager ? "eager" : "lazy"}
              className="h-full w-full object-cover transition-transform duration-slow ease-standard group-hover:scale-[1.05]"
            />
          </Link>

          {tag && (
            <span className="pointer-events-none absolute start-2.5 top-2.5 rounded-md bg-brand/90 px-2 py-0.5 text-2xs font-bold text-brand-foreground backdrop-blur-xs">
              {TAG_LABELS[tag]}
            </span>
          )}

          <button
            type="button"
            onClick={() => toggleFav(product.id)}
            aria-label={fav ? `إزالة ${product.name} من المفضلة` : `إضافة ${product.name} إلى المفضلة`}
            aria-pressed={fav}
            className={cn(
              "absolute end-2 top-2 grid h-10 w-10 place-items-center rounded-full bg-card/90 shadow-xs backdrop-blur-sm transition-all duration-fast active:scale-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-action",
              fav ? "text-accent" : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Heart size={18} className={cn(fav && "fill-accent text-accent")} aria-hidden="true" />
          </button>

          {outOfStock && (
            <div className="absolute inset-0 grid place-items-center bg-background/70 backdrop-blur-[2px]">
              <span className="rounded-lg border border-destructive/20 bg-card px-3 py-1 text-2xs font-bold text-destructive shadow-xs">
                نفد المخزون
              </span>
            </div>
          )}
        </div>

        <div className="fresh-card-3d-body flex flex-1 flex-col gap-1 p-3 sm:p-3.5">
          <Link to={`/product/${product.id}`} className="min-w-0">
            <h3 className="line-clamp-1 text-sm font-bold leading-snug text-foreground transition-colors duration-fast group-hover:text-action">
              {product.name}
            </h3>
          </Link>
          <p className="text-2xs text-muted-foreground">{product.unitLabel}</p>

          <div className="mt-auto flex items-end justify-between gap-2 pt-2.5">
            <div className="min-w-0">
              <p className="text-price font-extrabold text-primary tabular-nums">
                {formatSar(product.priceHalalas)}
              </p>
              <p className="text-2xs text-muted-foreground">لل{product.unitLabel}</p>
            </div>
            <button
              type="button"
              onClick={handleAdd}
              disabled={outOfStock}
              aria-label={`أضف ${product.name} إلى السلة`}
              className={cn(
                "grid h-11 w-11 shrink-0 place-items-center rounded-xl shadow-xs transition-all duration-fast active:scale-90 disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action",
                justAdded
                  ? "bg-primary text-primary-foreground ring-2 ring-action/30"
                  : "bg-action text-action-foreground hover:bg-action-hover"
              )}
            >
              {justAdded ? (
                <Check size={18} aria-hidden="true" />
              ) : (
                <Plus size={18} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </article>
    </div>
  );
}