import { Link } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import { ProductImage } from "@/components/fresh/ProductImage";

// Category card used on the home page and the categories screen. Shows the
// category emoji, its live product count and a small preview of real products.
export function CategoryTile({ category, count = 0, preview = [] }) {
  return (
    <Link
      to={`/category/${category.slug}`}
      className="fresh-card group flex flex-col gap-3 p-4 transition hover:border-action/40 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-action"
    >
      <div className="flex items-center gap-3">
        <span
          className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-secondary text-2xl"
          aria-hidden="true"
        >
          {category.emoji}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{category.name}</p>
          <p className="text-2xs text-muted-foreground">{count} منتج</p>
        </div>
        <ChevronLeft
          size={18}
          className="shrink-0 text-muted-foreground transition-transform group-hover:-translate-x-0.5"
          aria-hidden="true"
        />
      </div>

      {preview.length > 0 && (
        <div className="grid grid-cols-3 gap-1.5">
          {preview.map((p) => (
            <span
              key={p.id}
              className="block aspect-square overflow-hidden rounded-lg bg-secondary/60"
            >
              <ProductImage product={p} className="h-full w-full object-cover" />
            </span>
          ))}
        </div>
      )}
    </Link>
  );
}