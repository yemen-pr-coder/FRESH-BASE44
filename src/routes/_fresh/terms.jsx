import { createFileRoute } from "@tanstack/react-router";
import { LegalPageShell } from "@/components/fresh/LegalPageShell";
import { PUBLIC_CACHE_HEADERS, buildBreadcrumbJsonLd, buildSeoHead } from "@/lib/seo";
import { storeSettingsQueryOptions } from "@/lib/storefrontQueries";
import { DEFAULT_STORE_SETTINGS } from "@/lib/adminValidation";

export const Route = createFileRoute("/_fresh/terms")({
  headers: () => PUBLIC_CACHE_HEADERS,
  loader: async ({ context }) => ({
    storeSettings: await context.queryClient.ensureQueryData(storeSettingsQueryOptions()),
  }),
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
  const { storeSettings } = Route.useLoaderData();
  const s = { ...DEFAULT_STORE_SETTINGS, ...(storeSettings || {}) };

  return (
    <LegalPageShell
      title="الشروط والأحكام"
      subtitle={`تنظم هذه الشروط استخدامك لمتجر ${s.storeName} وإتمام الطلبات وتحصيل المدفوعات.`}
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
        <h2 className="text-lg font-bold text-foreground">2. الإفصاح التنظيمي والضريبي (بيانات التوثيق)</h2>
        <p>
          يعمل المتجر في مرحلة الاستعداد للإطلاق التجاري المنظم، ولا تزال بيانات السجل التجاري
          (CR) والشهادة الضريبية (VAT) والعنوان الوطني التفصيلي قيد الاعتماد والتوثيق النهائي
          من قِبل إدارة المتجر (بانتظار التأكيد الرسمي من التاجر قبل تفعيل الدفع الإلكتروني).
        </p>
        <ul className="list-disc space-y-1 ps-5 text-xs text-muted-foreground">
          <li>الاسم التجاري: {s.storeName}</li>
          <li>المقر التشغيلي المبدئي: {s.addressLine}</li>
          <li>التواصل الرسمي: <span dir="ltr">{s.email}</span> · <span dir="ltr">{s.phone}</span></li>
          <li>السجل التجاري / الرقم الضريبي: قيد الاستكمال والتوثيق</li>
        </ul>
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
