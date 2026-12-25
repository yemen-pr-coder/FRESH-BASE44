import { createFileRoute } from "@tanstack/react-router";
import { LegalPageShell } from "@/components/fresh/LegalPageShell";
import { PUBLIC_CACHE_HEADERS, buildBreadcrumbJsonLd, buildSeoHead } from "@/lib/seo";
import { storeSettingsQueryOptions } from "@/lib/storefrontQueries";
import { DELIVERY_SLOTS } from "@/lib/checkoutContext";
import { formatSar } from "@/lib/money";
import { DEFAULT_STORE_SETTINGS } from "@/lib/adminValidation";

export const Route = createFileRoute("/_fresh/shipping-policy")({
  headers: () => PUBLIC_CACHE_HEADERS,
  loader: async ({ context }) => ({
    storeSettings: await context.queryClient.ensureQueryData(storeSettingsQueryOptions()),
  }),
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
  const { storeSettings } = Route.useLoaderData();
  const s = { ...DEFAULT_STORE_SETTINGS, ...(storeSettings || {}) };

  return (
    <LegalPageShell
      title="سياسة الشحن والتوصيل المبرد"
      subtitle="نحافظ على سلسلة تبريد متواصلة من المستودع المبرد حتى باب منزلك."
    >
      <section className="space-y-2">
        <h2 className="text-lg font-bold text-foreground">1. نطاق التغطية وساعات التشغيل</h2>
        <p>
          نقدم خدمة التوصيل المبرد حالياً داخل نطاق التشغيل المعتمد ({s.addressLine})، وساعات
          خدمة العملاء اليومية هي: <strong>{s.openingHours}</strong>، مع خطة توسع تدريجية لتغطية
          بقية مدن المملكة.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-foreground">2. مواعيد ورسوم التوصيل المعتمدة</h2>
        <ul className="list-disc space-y-1.5 ps-5">
          <li>
            فترات التوصيل اليومية:{" "}
            {DELIVERY_SLOTS.map((slot) => slot.label).join(" و")}.
          </li>
          <li>
            رسوم التوصيل الأساسية:{" "}
            <strong>
              {s.deliveryFeeHalalas > 0 ? formatSar(s.deliveryFeeHalalas) : "مجاني"}
            </strong>
            {s.freeDeliveryOverHalalas > 0
              ? ` — ويصبح التوصيل مجانياً تلقائياً للطلبات من ${formatSar(s.freeDeliveryOverHalalas)} فأكثر.`
              : "."}
          </li>
          {s.minOrderHalalas > 0 && (
            <li>
              الحد الأدنى لقيمة الطلب:{" "}
              <strong>{formatSar(s.minOrderHalalas)}</strong> قبل احتساب رسوم التوصيل.
            </li>
          )}
          <li>تُنقل الفواكه والخضروات في مركبات مجهزة بالتبريد (2° – 6° مئوية).</li>
        </ul>
      </section>
    </LegalPageShell>
  );
}
