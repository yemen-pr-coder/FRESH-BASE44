import { Image } from "@/components/ui/image";

// Renders the active promotion from the persistent Promotion entity. When no
// promotion is active, a branded fallback banner is shown instead.
export function PromoBanner({ promotion }) {
  const p = promotion;
  const hasImage = Boolean(p?.image);

  return (
    <div className="relative overflow-hidden rounded-2xl bg-brand text-brand-foreground">
      {hasImage && (
        <>
          <Image
            src={p.image}
            alt={p.title || "عرض"}
            loading="lazy"
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div
            className="absolute inset-0 bg-gradient-to-t from-brand/95 via-brand/75 to-brand/40"
            aria-hidden="true"
          />
        </>
      )}

      <div className="relative z-10 flex min-h-[136px] items-center justify-between gap-4 p-5 md:min-h-[164px] md:p-7">
        <div className="max-w-lg">
          <span className="inline-flex rounded-pill bg-brand-foreground/15 px-2.5 py-0.5 text-2xs font-bold">
            {p?.badge || "عرض"}
          </span>
          <h3 className="mt-2 font-heading text-xl font-bold leading-tight md:text-2xl">
            {p?.title || "عروض موسمية طازجة"}
          </h3>
          <p className="mt-1 text-xs opacity-85 md:text-sm">
            {p?.subtitle || "طازجة يومياً من المزرعة إلى بابك"}
          </p>
          {p?.discountPercent ? (
            <span className="mt-2 inline-flex rounded-pill bg-accent px-2.5 py-1 text-2xs font-bold text-accent-foreground">
              خصم {p.discountPercent}٪
            </span>
          ) : null}
        </div>
        {!hasImage && (
          <span className="text-5xl opacity-90 select-none" aria-hidden="true">
            🥬
          </span>
        )}
      </div>
    </div>
  );
}