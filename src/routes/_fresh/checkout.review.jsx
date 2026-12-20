import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { MapPin, ShoppingBag } from "lucide-react";
import { useCart } from "@/lib/cartContext";
import { DELIVERY_SLOTS, useCheckout } from "@/lib/checkoutContext";
import { formatSar } from "@/lib/money";
import { storeSettingsQueryOptions } from "@/lib/storefrontQueries";
import { resolveDeliveryFee } from "@/lib/storeRules";
import { SubHeader } from "@/components/fresh/SubHeader";
import { CheckoutSteps } from "@/components/fresh/CheckoutSteps";
import { CartSummary } from "@/components/fresh/CartSummary";
import { StickyActionBar } from "@/components/fresh/StickyActionBar";
import { EmptyState } from "@/components/fresh/EmptyState";
import { PageError } from "@/components/fresh/PageError";

export const Route = createFileRoute("/_fresh/checkout/review")({
  ssr: false,
  head: () => ({
    meta: [{ title: "FRESH — مراجعة الطلب" }, { name: "robots", content: "noindex, nofollow" }],
  }),
  loader: async ({ context }) => ({
    storeSettings: await context.queryClient.ensureQueryData(storeSettingsQueryOptions()),
  }),
  errorComponent: PageError,
  component: CheckoutReviewScreen,
});

function CheckoutReviewScreen() {
  const { storeSettings } = Route.useLoaderData();
  const { lines, subtotalHalalas, itemCount } = useCart();
  const { address } = useCheckout();
  const navigate = useNavigate();

  // Authoritative fee for the saved settings. The server recomputes it again at
  // order time; the cart's own value is only a local estimate.
  const deliveryFeeHalalas = itemCount > 0 ? resolveDeliveryFee(subtotalHalalas, storeSettings) : 0;
  const totalHalalas = subtotalHalalas + deliveryFeeHalalas;
  const isFreeDelivery = itemCount > 0 && deliveryFeeHalalas === 0;
  const selectedSlotLabel =
    DELIVERY_SLOTS.find((s) => s.id === address?.deliverySlot)?.label ||
    DELIVERY_SLOTS[1].label;

  if (itemCount === 0) {
    return (
      <div className="pt-2">
        <SubHeader title="مراجعة الطلب" />
        <EmptyState
          icon={ShoppingBag}
          title="سلتك فارغة"
          action={
            <Link
              to="/categories"
              className="mt-2 inline-grid h-11 place-items-center rounded-pill bg-action px-6 font-bold text-action-foreground"
            >
              تصفح المنتجات
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="pb-40 md:pb-28">
      <SubHeader title="إتمام الطلب" subtitle="مراجعة الطلب" />

      <div className="mt-2 rounded-2xl border border-border bg-card p-4">
        <CheckoutSteps current={1} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_22rem] lg:items-start lg:gap-6">
        <div className="space-y-4">
          <div className="fresh-card flex items-start gap-3 p-4">
            <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-pill bg-action/10 text-action">
              <MapPin size={18} aria-hidden="true" />
            </span>
            <div className="flex-1">
              <p className="text-sm font-bold">بيانات المستلم والتوصيل</p>
              {address ? (
                <>
                  <p className="text-sm font-medium">
                    {address.recipientName} ·{" "}
                    <span dir="ltr" className="tabular-nums">
                      {address.phone}
                    </span>
                  </p>
                  <p className="text-2xs text-muted-foreground">
                    {address.details}، {address.city}
                  </p>
                  <p className="text-2xs text-muted-foreground mt-0.5">{selectedSlotLabel}</p>
                </>
              ) : (
                <p className="text-sm text-destructive">يرجى استكمال بيانات التوصيل أولاً</p>
              )}
            </div>
            <Link
              to="/checkout"
              className="shrink-0 rounded-pill px-2 py-1 text-sm font-semibold text-action focus-visible:outline focus-visible:outline-2 focus-visible:outline-action"
            >
              تغيير
            </Link>
          </div>

          <div className="fresh-card p-4">
            <p className="mb-3 text-sm font-bold">المنتجات</p>
            <div className="space-y-2">
              {lines.map((line) => (
                <div key={line.productId} className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate text-muted-foreground">
                    {line.product.name} × {line.quantity}
                  </span>
                  <span className="shrink-0 tabular-nums">
                    {formatSar(line.lineTotalHalalas)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-2 lg:sticky lg:top-24">
          <CartSummary
            subtotalHalalas={subtotalHalalas}
            deliveryFeeHalalas={deliveryFeeHalalas}
            totalHalalas={totalHalalas}
            isFreeDelivery={isFreeDelivery}
            settings={storeSettings}
          />
          <p className="px-1 text-2xs text-muted-foreground">
            يُحتسب المبلغ النهائي على الخادم عند تأكيد الطلب.
          </p>
        </div>
      </div>

      <StickyActionBar>
        <button
          type="button"
          onClick={() => navigate({ to: "/checkout/payment" })}
          className="h-12 w-full rounded-2xl bg-action font-bold text-action-foreground transition active:scale-[0.99] hover:bg-action-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
        >
          متابعة لطريقة الدفع
        </button>
      </StickyActionBar>
    </div>
  );
}