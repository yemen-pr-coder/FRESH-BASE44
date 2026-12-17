import { Link } from "@tanstack/react-router";
import { ArrowLeft, ShieldCheck, Snowflake, Sprout, Truck } from "lucide-react";
import { useCardTilt } from "@/lib/useCardTilt";
import heroHarvestImg from "@/assets/images/hero_orchard_harvest_1797466096872.webp";

const TRUST = [
  { icon: Sprout, title: "طازج من المزرعة", sub: "فرز وانتقاء يومي" },
  { icon: Snowflake, title: "سلسلة تبريد مستمرة", sub: "حفظ بين 2° و6°م" },
  { icon: Truck, title: "توصيل مبرد لبابك", sub: "فترات صباحية ومسائية" },
  { icon: ShieldCheck, title: "دفع مرن وآمن", sub: "نقداً أو شبكة عند الاستلام" },
];

export function HomeHero() {
  const { ref, onPointerMove, onPointerLeave } = useCardTilt(3);

  return (
    <section
      className="fresh-hero -mx-4 rounded-none md:mx-0 md:rounded-2xl"
      aria-label="مرحباً بك في FRESH"
    >
      <div aria-hidden="true" className="fresh-hero-mesh" />

      <div className="relative z-10 grid items-stretch gap-5 px-4 pb-6 pt-6 sm:px-6 md:gap-6 md:px-10 md:pt-10 lg:grid-cols-[1.08fr_0.92fr] lg:gap-10 lg:pb-8 lg:pt-11">
        {/* Editorial copy & primary action */}
        <div className="flex flex-col justify-center text-start">
          <p className="text-xs font-semibold tracking-wide text-accent">
            حصاد يومي مختار · التوصيل المبرد في الرياض
          </p>

          <h1 className="text-balance mt-3 font-heading text-3xl font-extrabold leading-[1.18] text-brand-foreground md:text-[2.65rem] lg:text-[3rem]">
            نضارة المزرعة المختارة
            <br />
            <span className="text-[#8BE4B4]">مباشرة إلى مائدتك</span>
          </h1>

          <p className="mt-4 max-w-xl text-sm leading-relaxed text-brand-foreground/85 md:text-base">
            فواكه وخضروات وورقيات طازجة تُقطف وتُفرز يومياً بعناية، بوحدات قياس دقيقة
            وأسعار شفافة بالريال السعودي دون وسطاء.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              to="/categories"
              className="fresh-btn-sheen inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-pill bg-accent px-7 text-sm font-extrabold text-accent-foreground shadow-md transition-all duration-base ease-standard hover:bg-accent-hover active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              تسوّق الطازج الآن
              <ArrowLeft size={17} aria-hidden="true" />
            </Link>
            <Link
              to="/search"
              className="inline-flex h-12 items-center justify-center whitespace-nowrap rounded-pill border border-brand-foreground/30 bg-brand-foreground/10 px-6 text-sm font-bold text-brand-foreground backdrop-blur-sm transition-all duration-base ease-standard hover:border-brand-foreground/55 hover:bg-brand-foreground/20 active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-foreground"
            >
              ابحث عن منتج
            </Link>
          </div>
        </div>

        {/* Studio photography stage with subtle 3D depth */}
        <div className="fresh-card-stage">
          <div
            ref={ref}
            onPointerMove={onPointerMove}
            onPointerLeave={onPointerLeave}
            className="fresh-card-3d group relative h-full min-h-[220px] overflow-hidden rounded-xl border border-brand-foreground/15 bg-black/25 shadow-lg lg:min-h-[310px]"
          >
          <img
            src={heroHarvestImg}
            alt="تشكيلة فواكه وخضروات FRESH الطازجة: برتقال، تفاح أخضر، رمان، تين وأوراق نعناع"
            loading="eager"
            decoding="async"
            fetchPriority="high"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover transition-transform duration-slow ease-standard group-hover:scale-[1.03]"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent"
          />
          <div className="fresh-float absolute inset-x-3 bottom-3 flex items-center justify-between gap-3 rounded-lg border border-white/15 bg-black/45 px-3.5 py-2.5 text-white backdrop-blur-md">
            <div>
              <p className="text-xs font-bold">ضمان الجودة خلال 6 ساعات</p>
              <p className="text-2xs text-white/75">استبدال فوري إذا لم يصلك بالدرجة المثالية</p>
            </div>
            <span className="shrink-0 text-xs font-extrabold text-accent tabular-nums">
              2°–6°C
            </span>
          </div>
        </div>
        </div>
      </div>

      {/* Full-width 4-pillar trust strip */}
      <div className="relative z-10 grid grid-cols-2 gap-3 border-t border-brand-foreground/15 bg-black/15 px-5 py-4 text-brand-foreground md:grid-cols-4 md:px-10">
        {TRUST.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.title} className="flex items-center gap-2.5">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-brand-foreground/10 text-accent">
                <Icon size={17} aria-hidden="true" />
              </span>
              <div className="min-w-0 text-start">
                <p className="truncate text-xs font-bold leading-tight">{item.title}</p>
                <p className="truncate text-2xs leading-tight text-brand-foreground/75">
                  {item.sub}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}