import { createFileRoute } from "@tanstack/react-router";
import { LegalPageShell } from "@/components/fresh/LegalPageShell";
import { PUBLIC_CACHE_HEADERS, buildBreadcrumbJsonLd, buildSeoHead } from "@/lib/seo";

export const Route = createFileRoute("/_fresh/terms")({
  headers: () => PUBLIC_CACHE_HEADERS,
  head: () =>
    buildSeoHead({
      title: "الشروط والأحكام — FRESH",
      description: "الشروط والأحكام المنظمة لاستخدام متجر FRESH وتقديم الطلبات والأسعار بالريال السعودي.",
      path: "/terms",
      jsonLd: buildBreadcrumbJsonLd([
        { name: "الرئيسية", path: "/" },
        { name: "الشروط والأحكام", path: "/terms" },
      ]),
    }),
  component: TermsPage,
});

function TermsPage() {
  return (
    <LegalPageShell
      title="الشروط والأحكام"
      subtitle="تنظم هذه الشروط استخدامك لمتجر FRESH وإتمام الطلبات وتحصيل المدفوعات."
    >
      <section className="space-y-2">
        <h2 className="text-lg font-bold text-foreground">1. قبول الطلب وتوفر المخزون</h2>
        <p>
          تُعرض المنتجات والأسعار بالريال السعودي، ويُعتمد الحساب النهائي للطلب على الخادم لحظة
          التأكيد لضمان دقة السعر وتوافر الدفعات الصالحة غير المنتهية. يحتفظ المتجر بحق إلغاء
          أي طلب يتعذر تجهيزه لأسباب لوجستية مع إشعار العميل فوراً.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-foreground">2. الإفصاح التنظيمي والضريبي</h2>
        <p>
          يعمل المتجر في مرحلة التشغيل التجريبي المنظم لحين إتمام استخراج السجل التجاري
          والشهادة الضريبية؛ لذا لا تُفرض أي ضريبة قيمة مضافة في هذه المرحلة ما لم يُعلن خلاف
          ذلك في الفاتورة النهائية بعد التسجيل الضريبي الرسمي.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-foreground">3. التزامات العميل عند التوصيل</h2>
        <p>
          يلتزم العميل بتزويد رقم جوال صحيح وعنوان دقيق والرد على اتصال المندوب في الفترة
          المختارة لضمان تسليم المنتجات الطازجة في حالتها المثالية دون تلف.
        </p>
      </section>
    </LegalPageShell>
  );
}
