import { createFileRoute, Link } from "@tanstack/react-router";
import { ShieldCheck, CreditCard, Wallet, CheckCircle2, Clock, ArrowRight } from "lucide-react";
import { LegalPageShell } from "@/components/fresh/LegalPageShell";
import { getPaymentCapabilities } from "@/lib/server-fns";
import { PUBLIC_CACHE_HEADERS, buildBreadcrumbJsonLd, buildSeoHead } from "@/lib/seo";

export const Route = createFileRoute("/_fresh/payments-soon")({
  headers: () => PUBLIC_CACHE_HEADERS,
  head: () =>
    buildSeoHead({
      title: "الدفع الإلكتروني — قريباً بعد التوثيق | FRESH",
      description:
        "بوابات الدفع الإلكتروني عبر مدى وApple Pay عبر ميسر وتاب ستُفعّل فور إتمام التوثيق التجاري (KYC/KYB).",
      path: "/payments-soon",
      jsonLd: buildBreadcrumbJsonLd([
        { name: "الرئيسية", path: "/" },
        { name: "الدفع الإلكتروني قريباً", path: "/payments-soon" },
      ]),
    }),
  loader: async () => ({ capabilities: await getPaymentCapabilities() }),
  component: PaymentsSoonPage,
});

const UPCOMING_METHODS = [
  {
    icon: Wallet,
    name: "مدى (Mada)",
    status: "مجهز تقنياً — بانتظار التوثيق",
    desc: "دفع فوري ببطاقات مدى السعودية عبر بوابة مرخصة من البنك المركزي السعودي.",
  },
  {
    icon: ShieldCheck,
    name: "Apple Pay",
    status: "مجهز تقنياً — بانتظار التوثيق",
    desc: "إتمام الطلب بلمسة واحدة من أجهزة آيفون وآيباد دون إدخال بيانات البطاقة.",
  },
  {
    icon: CreditCard,
    name: "Visa / Mastercard",
    status: "مجهز تقنياً — بانتظار التوثيق",
    desc: "حماية كاملة بتقنية 3D Secure وتوقيع Webhooks مشفر على الخادم.",
  },
];

function PaymentsSoonPage() {
  const { capabilities } = Route.useLoaderData();
  const providerLabel = capabilities?.provider === "tap" ? "Tap Payments" : "Moyasar (ميسر)";

  return (
    <LegalPageShell
      title="الدفع الإلكتروني — قريباً بعد التوثيق"
      subtitle="البنية البرمجية لبوابات الدفع السعودية جاهزة ومؤمّنة، وسيُفعّل الدفع الإلكتروني فور استكمال التوثيق التجاري (KYC/KYB)."
    >
      <div className="rounded-2xl border border-action/30 bg-action/5 p-4 text-sm">
        <div className="flex items-start gap-3">
          {capabilities?.enabled ? (
            <CheckCircle2 size={20} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
          ) : (
            <Clock size={20} className="mt-0.5 shrink-0 text-action" aria-hidden="true" />
          )}
          <div className="space-y-1">
            <p className="font-bold text-foreground">
              {capabilities?.enabled
                ? `تم تفعيل بوابة ${providerLabel} للدفع الإلكتروني`
                : `الحالة الحالية: قريباً بعد التوثيق (البوابة المهيأة: ${providerLabel})`}
            </p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              حتى إتمام إجراءات السجل التجاري والتحقق البنكي (KYC/KYB)، يبقى خيار
              <strong> الدفع عند الاستلام (نقداً أو عبر جهاز مدى مع المندوب)</strong> متاحاً لجميع
              الطلبات داخل الرياض.
            </p>
          </div>
        </div>
      </div>

      <section className="grid gap-3 pt-2 sm:grid-cols-3">
        {UPCOMING_METHODS.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.name} className="rounded-2xl border border-border bg-card p-4 space-y-2">
              <div className="flex items-center gap-2 text-primary">
                <Icon size={18} aria-hidden="true" />
                <h2 className="font-bold text-sm">{item.name}</h2>
              </div>
              <p className="text-2xs font-semibold text-accent">{item.status}</p>
              <p className="text-xs leading-relaxed text-muted-foreground">{item.desc}</p>
            </div>
          );
        })}
      </section>

      <section className="space-y-2 pt-2">
        <h2 className="text-base font-bold text-foreground">متطلبات التفعيل النهائي (KYC / KYB)</h2>
        <ul className="list-disc ps-5 space-y-1 text-xs leading-relaxed text-muted-foreground">
          <li>إصدار السجل التجاري أو وثيقة العمل الحر والحساب البنكي التجاري المربوط به.</li>
          <li>الحصول على مفاتيح الإنتاج ومفتاح التحقق السري لـ Webhooks من بوابة ميسر أو تاب.</li>
          <li>تفعيل متغير البيئة على الخادم لإتاحة الدفع المباشر بأمان دون كشف أي مفاتيح سرية.</li>
        </ul>
      </section>

      <div className="flex flex-wrap gap-3 pt-3">
        <Link
          to="/checkout"
          className="inline-flex h-11 items-center gap-2 rounded-2xl bg-action px-5 text-sm font-bold text-action-foreground hover:bg-action-hover"
        >
          متابعة الطلب بالدفع عند الاستلام
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
        <Link
          to="/categories"
          className="inline-flex h-11 items-center rounded-2xl border border-border bg-card px-5 text-sm font-semibold hover:bg-muted"
        >
          تصفح المنتجات الطازجة
        </Link>
      </div>
    </LegalPageShell>
  );
}
