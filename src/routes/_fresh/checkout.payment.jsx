import { useState } from "react";
import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Wallet, CreditCard, Banknote, Loader2, Info, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import { useCart } from "@/lib/cartContext";
import { useCheckout } from "@/lib/checkoutContext";
import { useOrders } from "@/lib/ordersContext";
import { placeOrder, getStoreSettings } from "@/lib/server-fns";
import { PAYMENT_METHODS } from "@/lib/demoData";
import { formatSar } from "@/lib/money";
import { resolveDeliveryFee } from "@/lib/storeRules";
import { SubHeader } from "@/components/fresh/SubHeader";
import { CheckoutSteps } from "@/components/fresh/CheckoutSteps";
import { CartSummary } from "@/components/fresh/CartSummary";
import { StickyActionBar } from "@/components/fresh/StickyActionBar";
import { EmptyState } from "@/components/fresh/EmptyState";
import { PageError } from "@/components/fresh/PageError";
import { cn } from "@/lib/utils";

const ICONS = { cash: Banknote, card: CreditCard, applepay: Wallet };

export const Route = createFileRoute("/_fresh/checkout/payment")({
  ssr: false,
  head: () => ({
    meta: [{ title: "FRESH — طريقة الدفع" }, { name: "robots", content: "noindex, nofollow" }],
  }),
  loader: async () => ({ storeSettings: await getStoreSettings() }),
  errorComponent: PageError,
  component: CheckoutPaymentScreen,
});

function CheckoutPaymentScreen() {
  const { storeSettings } = Route.useLoaderData();
  const { paymentMethodId, setPaymentMethodId, address } = useCheckout();
  const { lines, subtotalHalalas, clear } = useCart();
  // Displayed total, resolved from the saved store settings. The server
  // recomputes it at order time; these numbers are never sent back.
  const payableDeliveryFee = lines.length ? resolveDeliveryFee(subtotalHalalas, storeSettings) : 0;
  const payableTotal = subtotalHalalas + payableDeliveryFee;
  const { addDemoOrder } = useOrders();
  const navigate = useNavigate();
  const placeOrderFn = useServerFn(placeOrder);
  const [placing, setPlacing] = useState(false);
  // Stable per screen-mount key so a network retry or double-click resolves to
  // the same order server-side instead of creating a duplicate.
  const [idempotencyKey] = useState(() =>
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `fresh-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );

  const place = async () => {
    if (lines.length === 0) return;
    if (!address) {
      toast.error("يرجى إدخال بيانات التوصيل أولاً");
      navigate({ to: "/checkout" });
      return;
    }
    setPlacing(true);
    try {
      const created = await placeOrderFn({
        data: {
          items: lines.map((line) => ({
            productId: line.productId,
            quantity: line.quantity,
          })),
          idempotencyKey,
          customerName: address.recipientName,
          customerPhone: address.phone,
          addressLabel: address.label,
          addressDetails: address.details,
          city: address.city,
          paymentMethodId: "cash",
        },
      });
      // Keep a local copy for the customer's "my orders" view (public app, no
      // login to filter server orders by). The authoritative record is the entity.
      addDemoOrder({
        id: created.code,
        entityId: created.id,
        date: new Date().toISOString().slice(0, 10),
        status: created.status,
        totalHalalas: created.totalHalalas,
        items: created.items,
        timeline: [
          { status: "placed", label: "تم الطلب", done: true },
          { status: "confirmed", label: "تأكيد الطلب", done: false },
          { status: "preparing", label: "قيد التجهيز", done: false },
          { status: "out_for_delivery", label: "خرج للتوصيل", done: false },
          { status: "delivered", label: "تم التوصيل", done: false },
        ],
      });
      clear();
      navigate({ to: "/order/confirm", state: { orderId: created.code } });
    } catch (e) {
      toast.error(e?.message || "تعذر إرسال الطلب، حاول مرة أخرى");
    } finally {
      setPlacing(false);
    }
  };

  if (lines.length === 0) {
    return (
      <div className="pt-2">
        <SubHeader title="طريقة الدفع" />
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
    <div className="pb-44 md:pb-32">
      <SubHeader title="إتمام الطلب" subtitle="طريقة الدفع" />

      <div className="mt-2 rounded-2xl border border-border bg-card p-4">
        <CheckoutSteps current={2} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_22rem] lg:items-start lg:gap-6">
        <div className="space-y-3">
          <div className="flex items-start gap-2 rounded-2xl border border-action/30 bg-action/5 p-3">
            <Info size={17} className="mt-0.5 shrink-0 text-action" aria-hidden="true" />
            <p className="text-2xs leading-relaxed text-foreground">
              يتوفر حالياً الدفع عند الاستلام (نقداً أو شبكة مع المندوب). سيتم تفعيل الدفع الإلكتروني عبر مدى وApple Pay فور استكمال التوثيق التجاري.
            </p>
          </div>

          {PAYMENT_METHODS.map((method) => {
            const Icon = ICONS[method.icon] || Wallet;
            const enabled = method.id === "cash";
            const active = enabled && paymentMethodId === method.id;
            return (
              <button
                key={method.id}
                type="button"
                disabled={!enabled}
                onClick={() => enabled && setPaymentMethodId(method.id)}
                aria-pressed={active}
                className={cn(
                  "flex w-full items-center gap-3 rounded-2xl border bg-card p-4 text-start transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-action",
                  !enabled && "cursor-not-allowed opacity-60",
                  active
                    ? "border-action ring-1 ring-action"
                    : "border-border hover:border-action/40"
                )}
              >
                <span
                  className={cn(
                    "grid h-10 w-10 shrink-0 place-items-center rounded-pill",
                    active ? "bg-action/10 text-action" : "bg-secondary text-muted-foreground"
                  )}
                >
                  <Icon size={20} aria-hidden="true" />
                </span>
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-bold">{method.name}</p>
                    <span className="text-2xs font-semibold text-muted-foreground">
                      {enabled ? "· متاح الآن" : "· قريباً بعد التوثيق"}
                    </span>
                  </div>
                  <p className="text-2xs text-muted-foreground">{method.description}</p>
                </div>
                <span
                  className={cn(
                    "h-5 w-5 shrink-0 rounded-full border-2",
                    active ? "border-action bg-action" : "border-border"
                  )}
                  aria-hidden="true"
                />
              </button>
            );
          })}

          <div className="fresh-card p-4">
            <p className="text-sm font-bold">التوصيل إلى</p>
            {address ? (
              <>
                <p className="mt-1 text-sm font-medium">
                  {address.recipientName} · <span dir="ltr">{address.phone}</span>
                </p>
                <p className="text-2xs text-muted-foreground">
                  {address.details}، {address.city}
                </p>
              </>
            ) : (
              <p className="mt-1 text-sm text-destructive">يرجى إدخال بيانات التوصيل أولاً</p>
            )}
          </div>
        </div>

        <div className="space-y-2 lg:sticky lg:top-24">
          <CartSummary
            subtotalHalalas={subtotalHalalas}
            deliveryFeeHalalas={payableDeliveryFee}
            totalHalalas={payableTotal}
            isFreeDelivery={payableDeliveryFee === 0}
            settings={storeSettings}
          />
        </div>
      </div>

      <StickyActionBar>
        <div className="space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">الإجمالي</span>
            <span className="font-bold tabular-nums text-primary">{formatSar(payableTotal)}</span>
          </div>
          <button
            type="button"
            onClick={place}
            disabled={placing}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-action font-bold text-action-foreground transition active:scale-[0.99] hover:bg-action-hover disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
          >
            {placing ? (
              <>
                <Loader2 size={18} className="animate-spin" aria-hidden="true" /> جارٍ المعالجة...
              </>
            ) : (
              "تأكيد الطلب"
            )}
          </button>
        </div>
      </StickyActionBar>
    </div>
  );
}