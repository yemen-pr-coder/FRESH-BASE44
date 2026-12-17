import { createFileRoute } from "@tanstack/react-router";
import { LegalPageShell } from "@/components/fresh/LegalPageShell";
import { PUBLIC_CACHE_HEADERS, buildBreadcrumbJsonLd, buildSeoHead } from "@/lib/seo";

export const Route = createFileRoute("/_fresh/privacy")({
  headers: () => PUBLIC_CACHE_HEADERS,
  head: () =>
    buildSeoHead({
      title: "سياسة الخصوصية وحماية البيانات — FRESH",
      description: "توضح سياسة الخصوصية كيفية جمع بيانات الطلب والتوصيل وحمايتها وفق نظام حماية البيانات الشخصية السعودي (PDPL).",
      path: "/privacy",
      jsonLd: buildBreadcrumbJsonLd([
        { name: "الرئيسية", path: "/" },
        { name: "سياسة الخصوصية", path: "/privacy" },
      ]),
    }),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <LegalPageShell
      title="سياسة الخصوصية وحماية البيانات"
      subtitle="نلتزم بحماية خصوصية بياناتك الشخصية وفق مبادئ نظام حماية البيانات الشخصية في المملكة العربية السعودية (PDPL)."
    >
      <section className="space-y-2">
        <h2 className="text-lg font-bold text-foreground">1. البيانات التي نجمعها</h2>
        <p>
          نجمع الحد الأدنى اللازم لإتمام طلبك وتوصيله بدقة: الاسم الكامل، رقم الجوال، عنوان
          التوصيل (المدينة والحي والوصف)، وسجل الطلبات والمشتريات. لا نخزّن أي بيانات بطاقات
          ائتمانية داخل خوادمنا.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-foreground">2. الغرض من المعالجة</h2>
        <ul className="list-disc space-y-1.5 ps-5">
          <li>تنفيذ طلباتك وتجهيزها وتوصيلها إلى عنوانك المحدد.</li>
          <li>التواصل معك بخصوص حالة الطلب أو التنسيق عند التوصيل.</li>
          <li>تحسين جودة المنتجات وتوافر المخزون ومنع الطلبات المكررة أو الاحتيالية.</li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-foreground">3. مشاركة البيانات وحقوقك</h2>
        <p>
          لا نبيع بياناتك لأي طرف ثالث. قد تقتصر المشاركة على مناديب التوصيل أو مزود الدفع
          المرخص عند إتاحة الدفع الإلكتروني بالقدر اللازم لتنفيذ العملية. يحق لك طلب الاطلاع على
          بياناتك أو تصحيحها أو حذفها عبر مراسلتنا على{" "}
          <span className="font-semibold" dir="ltr">care@fresh.sa</span>.
        </p>
      </section>
    </LegalPageShell>
  );
}
