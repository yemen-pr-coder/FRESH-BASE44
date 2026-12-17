import { Link } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import { ProductImage } from "@/components/fresh/ProductImage";
import { useCardTilt } from "@/lib/useCardTilt";

export function CategoryTile({ category, count = 0, preview = [] }) {
  const { ref, onPointerMove, onPointerLeave } = useCardTilt(3.6);

  return (
    <div className="fresh-card-stage">
      <Link
        ref={ref}
        onPointerMove={onPointerMove}
        onPointerLeave={onPointerLeave}
        to={`/category/${category.slug}`}
        className="fresh-card fresh-card-3d group flex flex-col gap-3 p-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-action"
      >
        <div className="fresh-card-3d-body flex items-center gap-3">
          <span
            className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-secondary to-muted text-2xl transition-transform duration-base ease-standard group-hover:scale-105"
            aria-hidden="true"
          >
            {category.emoji}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-bold text-foreground transition-colors group-hover:text-primary">
              {category.name}
            </p>
            <p className="text-2xs text-muted-foreground tabular-nums">{count} منتج طازج</p>
          </div>
          <ChevronLeft
            size={18}
            className="shrink-0 text-muted-foreground transition-transform duration-fast group-hover:-translate-x-1 group-hover:text-action"
            aria-hidden="true"
          />
        </div>

        {preview.length > 0 && (
          <div className="fresh-card-3d-media grid grid-cols-3 gap-1.5">
            {preview.map((p) => (
              <span
                key={p.id}
                className="block aspect-square overflow-hidden rounded-lg bg-muted/60"
              >
                <ProductImage
                  product={p}
                  className="h-full w-full object-cover transition-transform duration-slow ease-standard group-hover:scale-[1.04]"
                />
              </span>
            ))}
          </div>
        )}
      </Link>
    </div>
  );
}