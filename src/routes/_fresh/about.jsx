import { createFileRoute } from "@tanstack/react-router";
import { LegalPageShell } from "@/components/fresh/LegalPageShell";
import { PUBLIC_CACHE_HEADERS, buildBreadcrumbJsonLd, buildSeoHead } from "@/lib/seo";
import { storeSettingsQueryOptions } from "@/lib/storefrontQueries";
import { DEFAULT_STORE_SETTINGS } from "@/lib/adminValidation";

export const Route = createFileRoute("/_fresh/about")({
  headers: () => PUBLIC_CACHE_HEADERS,
  loader: async ({ context }) => ({
    storeSettings: await context.queryClient.ensureQueryData(storeSettingsQueryOptions()),
  }),
  head: () =>
    buildSeoHead({
      title: "عن متجر FRESH — فواكه وخضروات طازجة يومياً",
      description: "تعرّف على قصة متجر FRESH ومعايير اختيار الفواكه والخضروات والتمور الطازجة وسلسلة التبريد في السعودية.",
      path: "/about",
      jsonLd: buildBreadcrumbJsonLd([
        { name: "الرئيسية", path: "/" },
        { name: "عن المتجر", path: "/about" },
      ]),
    }),
  component: AboutPage,
});

function AboutPage() {
  const { storeSettings } = Route.useLoaderData();
  const s = { ...DEFAULT_STORE_SETTINGS, ...(storeSettings || {}) };

  return (
    <LegalPageShell
      title={`عن متجر ${s.storeName}`}
      subtitle="جسر مباشر بين المزارع المختارة ومائدتك اليومية بجودة طازجة وسلسلة تبريد منضبطة."
    >
      <section className="space-y-2">
        <h2 className="text-lg font-bold text-foreground">رسالتنا</h2>
        <p>
          نؤمن في {s.storeName} بأن الحصول على فواكه وخضروات طازجة يجب أن يكون سهلاً وواضحاً دون
          مفاجآت في السعر أو الوزن. ننتقي المحاصيل يومياً عبر دفعات فحص جودة محكمة ونعتمد مبدأ
          الفرز الأولي قبل التعبئة لضمان نضارة كل طلب.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-foreground">معايير الجودة والتبريد</h2>
        <ul className="list-disc space-y-1.5 ps-5">
          <li>انتقاء يومي للفواكه الموسمية والخضروات والورقيات والتمور الفاخرة.</li>
          <li>حفظ الدفعات داخل بيئة مبردة (2° – 6° مئوية) وفق نظام تتبع تواريخ الصلاحية (FEFO).</li>
          <li>وحدات بيع واضحة بالوزن أو الحبة أو الصندوق مع أسعار معلنة بالهللات والريال السعودي.</li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-foreground">الشفافية والتطوير المستمر</h2>
        <p>
          نخدم عملاءنا حالياً في نطاق ({s.addressLine}) خلال ساعات العمل ({s.openingHours}) مع خيار
          الدفع عند الاستلام، ويجري استكمال متطلبات التوثيق التجاري الرسمي (السجل التجاري والضريبي
          والعنونة الوطنية) لإتاحة الدفع الإلكتروني عبر مدى وApple Pay والتوسع التدريجي لمدن المملكة.
        </p>
      </section>
    </LegalPageShell>
  );
}
