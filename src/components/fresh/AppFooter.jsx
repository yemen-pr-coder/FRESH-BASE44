import { Link } from "@tanstack/react-router";
import { Mail, MessageCircle, ShieldCheck, Truck } from "lucide-react";
import { BrandLogo } from "./BrandLogo";

const STORE_LINKS = [
  { to: "/", label: "الرئيسية" },
  { to: "/categories", label: "جميع الفئات" },
  { to: "/about", label: "عن المتجر" },
  { to: "/how-to-shop", label: "طريقة التسوق" },
  { to: "/contact", label: "اتصل بنا" },
];

const LEGAL_LINKS = [
  { to: "/privacy", label: "سياسة الخصوصية (PDPL)" },
  { to: "/terms", label: "الشروط والأحكام" },
  { to: "/shipping-policy", label: "سياسة الشحن والتبريد" },
  { to: "/returns", label: "الاسترجاع والاستبدال" },
  { to: "/payment-policy", label: "سياسة الدفع" },
];

export function AppFooter() {
  return (
    <footer className="mt-10 border-t border-border bg-card/70 pb-28 pt-10 md:pb-10">
      <div className="mx-auto w-full max-w-wide px-4 md:px-6">
        <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3">
            <Link
              to="/"
              className="inline-flex items-center gap-2.5 rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-action"
            >
              <BrandLogo size={36} />
              <span className="font-heading text-lg font-extrabold tracking-tight text-primary">
                FRESH
              </span>
            </Link>
            <p className="text-sm leading-relaxed text-muted-foreground">
              متجر سعودي متخصص في الفواكه والخضروات والتمور الطازجة المختارة يومياً من المزارع
              مع توصيل مبرد يحافظ على الجودة والنضارة.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <Truck size={14} className="text-action" aria-hidden="true" />
                توصيل مبرد داخل الرياض
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck size={14} className="text-action" aria-hidden="true" />
                ضمان جودة الطازج
              </span>
            </div>
          </div>

          <div>
            <h2 className="text-sm font-bold text-foreground">المتجر</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {STORE_LINKS.map((item) => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    className="text-muted-foreground transition-colors hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-action"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className="text-sm font-bold text-foreground">السياسات والتوثيق</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {LEGAL_LINKS.map((item) => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    className="text-muted-foreground transition-colors hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-action"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-3">
            <h2 className="text-sm font-bold text-foreground">التواصل والدفع</h2>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li>
                <a
                  href="mailto:care@fresh.sa"
                  className="inline-flex items-center gap-2 transition-colors hover:text-primary"
                >
                  <Mail size={15} aria-hidden="true" />
                  <span dir="ltr">care@fresh.sa</span>
                </a>
              </li>
              <li>
                <Link
                  to="/contact"
                  className="inline-flex items-center gap-2 transition-colors hover:text-primary"
                >
                  <MessageCircle size={15} aria-hidden="true" />
                  خدمة العملاء: يومياً 8 ص – 11 م
                </Link>
              </li>
            </ul>

            <div className="space-y-1.5 pt-2">
              <p className="text-xs font-semibold text-foreground">وسائل الدفع</p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                الدفع عند الاستلام (نقداً أو شبكة عند الباب) متاح الآن. الدفع الإلكتروني عبر مدى
                وApple Pay سيُفعّل فور استكمال التوثيق التجاري.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-8 flex flex-col gap-3 border-t border-border pt-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getUTCFullYear()} FRESH — جميع الحقوق محفوظة.</p>
          <div className="flex flex-wrap items-center gap-4">
            <a
              href="/sitemap.xml"
              className="transition-colors hover:text-primary"
            >
              خريطة الموقع
            </a>
            <Link to="/privacy" className="transition-colors hover:text-primary">
              الخصوصية
            </Link>
            <Link to="/terms" className="transition-colors hover:text-primary">
              الشروط
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
