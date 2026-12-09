import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { PromoBanner } from "@/components/fresh/PromoBanner";
import { cn } from "@/lib/utils";

export function PromoCarousel({ promotions = [] }) {
  const [index, setIndex] = useState(0);

  if (!promotions || promotions.length === 0) {
    return <PromoBanner promotion={null} />;
  }

  const safeIndex = index % promotions.length;
  const active = promotions[safeIndex];

  if (promotions.length === 1) {
    return <PromoBanner promotion={active} />;
  }

  const prev = () => setIndex((i) => (i - 1 + promotions.length) % promotions.length);
  const next = () => setIndex((i) => (i + 1) % promotions.length);

  return (
    <div className="relative">
      <PromoBanner promotion={active} />

      <div className="mt-2 flex items-center justify-center gap-2">
        <button
          type="button"
          onClick={prev}
          aria-label="العرض السابق"
          className="grid h-8 w-8 place-items-center rounded-pill border border-border bg-card text-foreground transition hover:bg-secondary"
        >
          <ChevronRight size={16} aria-hidden="true" />
        </button>

        <div className="flex items-center gap-1.5">
          {promotions.map((p, i) => (
            <button
              key={p.id || i}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={`عرض ${i + 1}`}
              aria-current={i === safeIndex ? "true" : undefined}
              className={cn(
                "h-2 rounded-pill transition-all",
                i === safeIndex ? "w-5 bg-primary" : "w-2 bg-border hover:bg-muted-foreground"
              )}
            />
          ))}
        </div>

        <button
          type="button"
          onClick={next}
          aria-label="العرض التالي"
          className="grid h-8 w-8 place-items-center rounded-pill border border-border bg-card text-foreground transition hover:bg-secondary"
        >
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export { PromoBanner };