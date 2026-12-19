import { createFileRoute, Link } from "@tanstack/react-router";
import { LegalPageShell } from "@/components/fresh/LegalPageShell";
import { PUBLIC_CACHE_HEADERS, buildBreadcrumbJsonLd, buildSeoHead } from "@/lib/seo";

export const Route = createFileRoute("/_fresh/payment-policy")({
  headers: () => PUBLIC_CACHE_HEADERS,
  head: () =>
    buildSeoHead({
      title: "سياسة الدفع والوسائل المعتمدة — FRESH",
      description: "تعرّف على خيارات الدفع المتاحة في متجر FRESH وخطة تفعيل بوابات مدى وApple Pay الآمنة.",
      path: "/payment-policy",
      jsonLd: buildBreadcrumbJsonLd([
        { name: "الرئيسية", path: "/" },
        { name: "سياسة الدفع", path: "/payment-policy" },
      ]),
    }),
  component: PaymentPolicyPage,
});

function PaymentPolicyPage() {
  return (
    <LegalPageShell
      title="سياسة الدفع والوسائل المعتمدة"
      subtitle="شفافية كاملة حول وسائل الدفع المفعّلة حالياً والوسائل المجدولة بعد إتمام التوثيق التجاري."
    >
      <section className="space-y-2">
        <h2 className="text-lg font-bold text-foreground">1. الوسيلة المفعّلة حالياً</h2>
        <p>
          يتوفر حالياً خيار <strong>الدفع عند الاستلام</strong> (نقداً أو عبر جهاز مدى مع المندوب
          عند الباب) لجميع الطلبات المحلية داخل نطاق التغطية.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-foreground">2. الدفع الإلكتروني (مدى وApple Pay)</h2>
        <p>
          تُستكمل حالياً إجراءات التوثيق التجاري (KYC/KYB) لربط بوابات الدفع السعودية المرخصة
          (ميسر / تاب) لدعم بطاقات <strong>مدى</strong> و<strong>Visa / Mastercard</strong> و
          <strong>Apple Pay</strong> بتشفير كامل ودون حفظ أي بيانات بطاقة على خوادم المتجر.
        </p>
        <p className="pt-1">
          <Link
            to="/payments-soon"
            className="font-bold text-primary underline underline-offset-4 hover:text-action"
          >
            استعرض حالة الدفع الإلكتروني (قريباً بعد التوثيق)
          </Link>
        </p>
      </section>
    </LegalPageShell>
  );
}
