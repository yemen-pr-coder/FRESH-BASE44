import { createFileRoute } from "@tanstack/react-router";
import { LegalPageShell } from "@/components/fresh/LegalPageShell";
import { PUBLIC_CACHE_HEADERS, buildBreadcrumbJsonLd, buildSeoHead } from "@/lib/seo";

export const Route = createFileRoute("/_fresh/returns")({
  headers: () => PUBLIC_CACHE_HEADERS,
  head: () =>
    buildSeoHead({
      title: "سياسة الاسترجاع والاستبدال للمنتجات الطازجة — FRESH",
      description: "ضمان الجودة والاستبدال أو التعويض السريع للفواكه والخضروات في حال وجود أي تلف أو نقص عند التسليم.",
      path: "/returns",
      jsonLd: buildBreadcrumbJsonLd([
        { name: "الرئيسية", path: "/" },
        { name: "الاسترجاع والاستبدال", path: "/returns" },
      ]),
    }),
  component: ReturnsPolicyPage,
});

function ReturnsPolicyPage() {
  return (
    <LegalPageShell
      title="سياسة الاسترجاع والاستبدال"
      subtitle="نضمن وصول منتجاتك طازجة وسليمة، ونعالج أي ملاحظة جودة فوراً دون تعقيد."
    >
      <section className="space-y-2">
        <h2 className="text-lg font-bold text-foreground">1. حق الفحص عند الاستلام وضمان 6 ساعات</h2>
        <p>
          نظراً لطبيعة الفواكه والخضروات الطازجة القابلة للتلف، نرجو فحص الأصناف عند التسليم أو
          إبلاغنا خلال <strong>6 ساعات</strong> من استلام الطلب مع إرفاق صورة واضحة في حال وجود
          تلف أو اختلاف في الصنف أو الوزن.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-foreground">2. الاستبدال أو استرداد المبلغ</h2>
        <ul className="list-disc space-y-1.5 ps-5">
          <li>يُستبدل الصنف المتضرر مجاناً في أقرب رحلة توصيل متاحة، أو يُسترد كامل قيمته للعميل.</li>
          <li>لا يمكن استرجاع المنتجات الطازجة بعد مرور 6 ساعات من الاستلام أو في حال سوء التخزين من قبل المستلم.</li>
          <li>يمكن إلغاء الطلب مجاناً قبل بدء مرحلة التجهيز وخروج المندوب.</li>
        </ul>
      </section>
    </LegalPageShell>
  );
}
