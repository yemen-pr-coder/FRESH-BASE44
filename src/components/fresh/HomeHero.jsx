import { Link } from "@tanstack/react-router";
import { ArrowLeft, Sprout, Truck, ShieldCheck } from "lucide-react";

const TRUST = [
  { icon: Sprout, title: "طازج من المزرعة", sub: "يُختار يومياً" },
  { icon: Truck, title: "توصيل إلى بابك", sub: "داخل الرياض" },
  { icon: ShieldCheck, title: "دفع عند الاستلام", sub: "أو بالبطاقة" },
];

// Storefront hero. The gradient and the concentric ripple floor are pure CSS
// (tokens only), so the section costs no image bytes and never shifts layout.
export function HomeHero() {
  return (
    <section
      className="fresh-hero -mx-4 rounded-none md:mx-0 md:rounded-2xl"
      aria-label="مرحباً بك في FRESH"
    >
      <div aria-hidden="true" className="fresh-hero-rings" />

      <div className="relative z-10 flex flex-col items-center gap-4 px-5 pb-7 pt-10 text-center md:gap-5 md:px-10 md:pb-10 md:pt-16">
        <span className="inline-flex items-center gap-2 rounded-pill border border-primary/15 bg-background/70 px-3 py-1 text-2xs font-semibold text-primary backdrop-blur">
          <span className="h-1.5 w-1.5 rounded-full bg-action" aria-hidden="true" />
          فواكه وخضروات وورقيات طازجة
        </span>

        <h1 className="max-w-3xl font-heading text-3xl font-extrabold leading-[1.18] tracking-tight text-primary md:text-5xl">
          طازج من المزرعة
          <br className="hidden md:block" /> إلى باب منزلك
        </h1>

        <p className="max-w-xl text-sm leading-relaxed text-primary/80 md:text-base">
          منتجات مختارة بعناية، بوحدات قياس واضحة وأسعار معلنة، تُوصّل إليك في الرياض.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          <Link
            to="/categories"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-pill bg-brand px-6 text-sm font-bold text-brand-foreground shadow-sm transition-colors duration-fast hover:bg-primary-hover active:bg-primary-active focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
          >
            تسوّق الآن
            <ArrowLeft size={16} aria-hidden="true" />
          </Link>
          <Link
            to="/search"
            className="inline-flex h-11 items-center justify-center rounded-pill border border-brand/30 px-6 text-sm font-bold text-primary transition-colors duration-fast hover:bg-brand hover:text-brand-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
          >
            ابحث عن منتج
          </Link>
        </div>
      </div>

      <div className="relative z-10 grid grid-cols-3 gap-2 border-t border-brand-foreground/15 px-5 py-4 text-brand-foreground md:px-10 md:py-5">
        {TRUST.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.title} className="flex items-center justify-center gap-2 text-center">
              <Icon size={18} className="shrink-0 opacity-90" aria-hidden="true" />
              <div className="text-start">
                <p className="text-2xs font-bold leading-tight md:text-xs">{item.title}</p>
                <p className="text-2xs leading-tight opacity-70">{item.sub}</p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}