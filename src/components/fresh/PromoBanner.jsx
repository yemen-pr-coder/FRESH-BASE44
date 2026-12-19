import { Image } from "@/components/ui/image";
import { useCardTilt } from "@/lib/useCardTilt";
import { resolveMediaUrl } from "@/lib/mediaUrl";
import seasonalCrateImg from "@/assets/images/promo_seasonal_crate_1797466097124.webp";

// Renders the active promotion from the persistent Promotion entity, falling back
// cleanly to our studio seasonal harvest photography instead of a flat icon.
export function PromoBanner({ promotion }) {
  const p = promotion;
  const imgSrc = resolveMediaUrl(p?.image) || seasonalCrateImg;
  const { ref, onPointerMove, onPointerLeave } = useCardTilt(2.4);

  return (
    <div className="fresh-card-stage">
      <div
        ref={ref}
        onPointerMove={onPointerMove}
        onPointerLeave={onPointerLeave}
        className="fresh-card-3d group relative overflow-hidden rounded-2xl border border-border/70 bg-brand text-brand-foreground shadow-sm"
      >
        <Image
          src={imgSrc}
          alt={p?.title || "عروض FRESH الموسمية"}
          loading="lazy"
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-slow ease-standard group-hover:scale-[1.03]"
        />
        <div
          className="absolute inset-0 bg-gradient-to-l from-brand/95 via-brand/80 to-brand/35"
          aria-hidden="true"
        />

        <div className="fresh-card-3d-body relative z-10 flex min-h-[156px] items-center justify-between gap-4 p-5 md:min-h-[184px] md:p-8">
        <div className="max-w-lg space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-2xs font-bold text-accent">
            <span>{p?.badge || "مختارات الموسم"}</span>
            {p?.discountPercent ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">خصم حتى {p.discountPercent}٪</span>
              </>
            ) : null}
          </div>
          <h3 className="text-balance font-heading text-xl font-extrabold leading-tight md:text-2xl">
            {p?.title || "صندوق الحصاد الموسمي الطازج"}
          </h3>
          <p className="text-xs leading-relaxed text-brand-foreground/85 md:text-sm">
            {p?.subtitle || "فواكه وخضروات وورقيات مختارة يومياً من المزرعة بتغليف مبرد يحفظ الطعم."}
          </p>
        </div>
      </div>
      </div>
    </div>
  );
}