import { SORT_OPTIONS } from "@/lib/catalogSort";
import { cn } from "@/lib/utils";

// Sort + availability controls for the product listing. Purely a view over the
// products the loader returned — it never refetches or changes prices.
export function SortBar({ sort, onSort, inStockOnly, onToggleStock, resultCount }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-2xs font-medium text-muted-foreground">
          {resultCount} {resultCount === 1 ? "منتج" : "منتجات"}
        </p>
        <button
          type="button"
          onClick={onToggleStock}
          aria-pressed={inStockOnly}
          className={cn(
            "min-h-[40px] rounded-pill border px-3.5 text-2xs font-semibold transition-colors duration-fast focus-visible:outline focus-visible:outline-2 focus-visible:outline-action",
            inStockOnly
              ? "border-action bg-action/10 text-action"
              : "border-border bg-card text-muted-foreground hover:text-foreground"
          )}
        >
          المتوفر فقط
        </button>
      </div>

      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0">
        {SORT_OPTIONS.map((option) => {
          const active = sort === option.value;
          return (
            <button
              key={option.value}
              type="button"
              onClick={() => onSort(option.value)}
              aria-pressed={active}
              className={cn(
                "min-h-[40px] shrink-0 rounded-pill border px-3.5 py-2 text-2xs font-semibold transition-colors duration-fast focus-visible:outline focus-visible:outline-2 focus-visible:outline-action",
                active
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-muted-foreground hover:text-foreground"
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}