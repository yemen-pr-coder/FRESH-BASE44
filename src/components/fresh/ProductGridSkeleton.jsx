import { cn } from "@/lib/utils";

// Placeholder grid shown while a route's loader is running, so navigation never
// lands on a blank screen.
export function ProductGridSkeleton({ count = 6, className }) {
  return (
    <div
      className={cn(
        "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 lg:gap-4",
        className
      )}
      aria-hidden="true"
    >
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="fresh-card overflow-hidden">
          <div className="aspect-square animate-pulse bg-secondary/70" />
          <div className="space-y-2 p-3">
            <div className="h-3 w-3/4 animate-pulse rounded-pill bg-secondary/70" />
            <div className="h-2.5 w-1/3 animate-pulse rounded-pill bg-secondary/60" />
            <div className="flex items-center justify-between pt-2">
              <div className="h-3.5 w-14 animate-pulse rounded-pill bg-secondary/70" />
              <div className="h-8 w-8 animate-pulse rounded-pill bg-secondary/70" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}