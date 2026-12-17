import { createFileRoute } from "@tanstack/react-router";
import { LegalPageShell } from "@/components/fresh/LegalPageShell";
import { PUBLIC_CACHE_HEADERS, buildBreadcrumbJsonLd, buildSeoHead } from "@/lib/seo";

export const Route = createFileRoute("/_fresh/shipping-policy")({
  headers: () => PUBLIC_CACHE_HEADERS,
  head: () =>
    buildSeoHead({
      title: "سياسة الشحن والتوصيل المبرد — FRESH",
      description: "تفاصيل مناطق التغطية، رسوم التوصيل، والتسليم المبرد للفواكه والخضروات الطازجة في متجر FRESH.",
      path: "/shipping-policy",
      jsonLd: buildBreadcrumbJsonLd([
        { name: "الرئيسية", path: "/" },
        { name: "سياسة الشحن والتوصيل", path: "/shipping-policy" },
      ]),
    }),
  component: ShippingPolicyPage,
});

function ShippingPolicyPage() {
  return (
    <LegalPageShell
      title="سياسة الشحن والتوصيل المبرد"
      subtitle="نحافظ على سلسلة تبريد متواصلة من المستودع المبرد حتى باب منزلك."
    >
      <section className="space-y-2">
        <h2 className="text-lg font-bold text-foreground">1. نطاق التغطية الحالي</h2>
        <p>
          نقدم خدمة التوصيل المبرد حالياً داخل أحياء مدينة الرياض، مع خطة توسع تدريجية لتغطية
          بقية مدن المملكة بالتعاون مع شركاء الشحن المبرد المعتمدين.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-foreground">2. مواعيد ورسوم التوصيل</h2>
        <ul className="list-disc space-y-1.5 ps-5">
          <li>فترتا توصيل يوميتان: الفترة الصباحية (9 ص – 1 ظهراً) والفترة المسائية (4 م – 10 م).</li>
          <li>تُحسب رسوم التوصيل أو حد التوصيل المجاني تلقائياً في ملخص السلة قبل تأكيد الطلب.</li>
          <li>تُنقل الفواكه والخضروات في مركبات مجهزة بالتبريد (2° – 6° مئوية).</li>
        </ul>
      </section>
    </LegalPageShell>
  );
}
