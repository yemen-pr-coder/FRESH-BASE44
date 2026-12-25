import { Link } from "@tanstack/react-router";
import { Mail, MessageCircle, Phone, ShieldCheck, Truck } from "lucide-react";
import { DEFAULT_STORE_SETTINGS } from "@/lib/adminValidation";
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

export function AppFooter({ storeSettings } = {}) {
  const settings = { ...DEFAULT_STORE_SETTINGS, ...(storeSettings || {}) };
  const supportEmail = settings.email || DEFAULT_STORE_SETTINGS.email;
  const openingHours = settings.openingHours || DEFAULT_STORE_SETTINGS.openingHours;
  const supportPhone = settings.phone || DEFAULT_STORE_SETTINGS.phone;
  const storeName = settings.storeName || DEFAULT_STORE_SETTINGS.storeName;

  return (
    <footer className="mt-12 border-t border-border bg-brand text-brand-foreground pb-[calc(7rem+env(safe-area-inset-bottom))] pt-12 md:pb-12">
      <div className="mx-auto w-full max-w-wide px-4 md:px-6">
        <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3.5">
            <Link
              to="/"
              className="group inline-flex items-center rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
            >
              <BrandLogo size={38} showWordmark tone="light" />
            </Link>
            <p className="text-sm leading-relaxed text-brand-foreground/80">
              متجر {storeName} متخصص في الفواكه والخضروات والتمور الطازجة المختارة يومياً من المزارع
              مع توصيل مبرد يحافظ على الجودة والنضارة.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-brand-foreground/80">
              <span className="inline-flex items-center gap-1.5">
                <Truck size={14} className="text-accent" aria-hidden="true" />
                {settings.addressLine || "توصيل مبرد داخل الرياض"}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck size={14} className="text-accent" aria-hidden="true" />
                ضمان جودة الطازج
              </span>
            </div>
          </div>

          <div>
            <h2 className="text-sm font-bold text-brand-foreground">المتجر</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {STORE_LINKS.map((item) => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    className="inline-block text-brand-foreground/75 transition-all duration-fast hover:-translate-x-0.5 hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className="text-sm font-bold text-brand-foreground">السياسات والتوثيق</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {LEGAL_LINKS.map((item) => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    className="inline-block text-brand-foreground/75 transition-all duration-fast hover:-translate-x-0.5 hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-3">
            <h2 className="text-sm font-bold text-brand-foreground">التواصل والدفع</h2>
            <ul className="space-y-2 text-sm text-brand-foreground/80">
              <li>
                <a
                  href={`mailto:${supportEmail}`}
                  className="inline-flex items-center gap-2 transition-colors hover:text-accent"
                >
                  <Mail size={15} className="text-accent" aria-hidden="true" />
                  <span dir="ltr">{supportEmail}</span>
                </a>
              </li>
              {supportPhone && (
                <li className="inline-flex items-center gap-2">
                  <Phone size={15} className="text-accent" aria-hidden="true" />
                  <span dir="ltr" className="tabular-nums">{supportPhone}</span>
                </li>
              )}
              <li>
                <Link
                  to="/contact"
                  className="inline-flex items-center gap-2 transition-colors hover:text-accent"
                >
                  <MessageCircle size={15} className="text-accent" aria-hidden="true" />
                  خدمة العملاء: {openingHours}
                </Link>
              </li>
            </ul>

            <div className="space-y-1.5 rounded-xl border border-brand-foreground/15 bg-black/15 p-3">
              <p className="text-xs font-bold text-accent">وسائل الدفع</p>
              <p className="text-xs leading-relaxed text-brand-foreground/80">
                الدفع عند الاستلام (نقداً أو شبكة عند الباب) متاح الآن. مدى وApple Pay قريباً بعد
                استكمال التوثيق التجاري.
              </p>
              <Link
                to="/payments-soon"
                className="inline-block text-xs font-semibold text-accent underline underline-offset-4 hover:opacity-90"
              >
                تفاصيل الدفع الإلكتروني
              </Link>
            </div>
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-3 border-t border-brand-foreground/15 pt-6 text-xs text-brand-foreground/70 sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getUTCFullYear()} {storeName} — جميع الحقوق محفوظة.</p>
          <div className="flex flex-wrap items-center gap-4">
            <a href="/sitemap.xml" className="transition-colors hover:text-accent">
              خريطة الموقع
            </a>
            <Link to="/privacy" className="transition-colors hover:text-accent">
              الخصوصية
            </Link>
            <Link to="/terms" className="transition-colors hover:text-accent">
              الشروط
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
