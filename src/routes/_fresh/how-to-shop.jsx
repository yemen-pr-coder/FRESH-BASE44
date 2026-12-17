import { createFileRoute } from "@tanstack/react-router";
import { LegalPageShell } from "@/components/fresh/LegalPageShell";
import { PUBLIC_CACHE_HEADERS, buildBreadcrumbJsonLd, buildSeoHead } from "@/lib/seo";

export const Route = createFileRoute("/_fresh/how-to-shop")({
  headers: () => PUBLIC_CACHE_HEADERS,
  head: () =>
    buildSeoHead({
      title: "طريقة التسوق والطلب — FRESH",
      description: "خطوات بسيطة لاختيار الفواكه والخضروات الطازجة وتحديد الكمية وإتمام الطلب كضيف أو مسجل عبر FRESH.",
      path: "/how-to-shop",
      jsonLd: buildBreadcrumbJsonLd([
        { name: "الرئيسية", path: "/" },
        { name: "طريقة التسوق", path: "/how-to-shop" },
      ]),
    }),
  component: HowToShopPage,
});

function HowToShopPage() {
  return (
    <LegalPageShell
      title="طريقة التسوق والطلب"
      subtitle="أربع خطوات واضحة لوصول طلبك الطازج إلى باب منزلك بسرعة وأمان."
    >
      <ol className="space-y-4">
        <li className="rounded-2xl border border-border bg-card p-4">
          <h2 className="font-bold text-foreground">1. تصفح الفئات أو ابحث بالاسم</h2>
          <p className="mt-1 text-muted-foreground">
            اختر من أقسام الفواكه أو الخضروات أو التمور أو الورقيات، أو استخدم شريط البحث السريع
            للوصول للمنتج المطلوب مباشرة.
          </p>
        </li>
        <li className="rounded-2xl border border-border bg-card p-4">
          <h2 className="font-bold text-foreground">2. حدد الكمية بالوزن أو الحبة</h2>
          <p className="mt-1 text-muted-foreground">
            يدعم كل منتج خطوة كمية واضحة (مثل 0.5 كجم أو 1 حبة)، ويظهر لك الإجمالي الفوري قبل
            الإضافة للسلة.
          </p>
        </li>
        <li className="rounded-2xl border border-border bg-card p-4">
          <h2 className="font-bold text-foreground">3. أدخل بيانات التوصيل كضيف بدون تعقيد</h2>
          <p className="mt-1 text-muted-foreground">
            لا تحتاج لإنشاء حساب مسبق؛ أدخل اسمك ورقم الجوال السعودي والحي وفترة التوصيل
            المفضلة مباشرة في صفحة إتمام الطلب.
          </p>
        </li>
        <li className="rounded-2xl border border-border bg-card p-4">
          <h2 className="font-bold text-foreground">4. راجع الطلب وأكد الدفع عند الاستلام</h2>
          <p className="mt-1 text-muted-foreground">
            تتحقق خوادمنا من توفر الكمية وصلاحية الدفعات وحساب الرسوم بدقة، ويصلك الطلب في الموعد
            المحدد مع سداد القيمة عند الاستلام.
          </p>
        </li>
      </ol>
    </LegalPageShell>
  );
}
