import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { ProductImage } from "@/components/fresh/ProductImage";
import { Trash2, ShoppingBag } from "lucide-react";
import { useCart } from "@/lib/cartContext";
import { formatSar } from "@/lib/money";
import { resolveDeliveryFee } from "@/lib/storeRules";
import { storeSettingsQueryOptions } from "@/lib/storefrontQueries";
import { SubHeader } from "@/components/fresh/SubHeader";
import { QuantityStepper } from "@/components/fresh/QuantityStepper";
import { CartSummary } from "@/components/fresh/CartSummary";
import { StickyActionBar } from "@/components/fresh/StickyActionBar";
import { EmptyState } from "@/components/fresh/EmptyState";
import { PageError } from "@/components/fresh/PageError";
import {
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from "@/components/ui/alert-dialog";

export const Route = createFileRoute("/_fresh/cart")({
  ssr: false,
  head: () => ({
    meta: [{ title: "FRESH — السلة" }, { name: "robots", content: "noindex, nofollow" }],
  }),
  loader: async ({ context }) => ({
    storeSettings: await context.queryClient.ensureQueryData(storeSettingsQueryOptions()),
  }),
  errorComponent: PageError,
  component: CartScreen,
});

function CartScreen() {
  const { storeSettings } = Route.useLoaderData();
  const { lines, subtotalHalalas, itemCount, setQty, remove, clear } = useCart();
  const navigate = useNavigate();

  // Displayed fee resolved from the saved store settings. The server recomputes
  // it at order time — this value is never sent with the order.
  const deliveryFeeHalalas = lines.length
    ? resolveDeliveryFee(subtotalHalalas, storeSettings)
    : 0;
  const totalHalalas = subtotalHalalas + deliveryFeeHalalas;
  const isFreeDelivery = lines.length > 0 && deliveryFeeHalalas === 0;

  if (itemCount === 0) {
    return (
      <div className="pt-2">
        <SubHeader title="سلة التسوق" />
        <EmptyState
          icon={ShoppingBag}
          title="سلتك فارغة"
          message="ابدأ بإضافة الفواكه والخضروات الطازجة إلى سلتك."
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
    <div className="pb-40 md:pb-32">
      <SubHeader
        title="سلة التسوق"
        subtitle={`${itemCount} منتج`}
        action={
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <button
                type="button"
                aria-label="إفراغ السلة"
                className="flex min-h-[44px] items-center gap-1 px-2 text-sm font-semibold text-destructive transition hover:opacity-80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-action"
              >
                <Trash2 size={16} aria-hidden="true" /> إفراغ
              </button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>إفراغ السلة</AlertDialogTitle>
                <AlertDialogDescription>
                  سيتم حذف جميع المنتجات من سلتك. لا يمكن التراجع عن هذا الإجراء.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>إلغاء</AlertDialogCancel>
                <AlertDialogAction onClick={clear}>تأكيد الإفراغ</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        }
      />

      <div className="mt-3 grid gap-4 lg:grid-cols-[1fr_22rem] lg:items-start lg:gap-6">
        <div className="space-y-3">
          {lines.map((line) => (
            <div key={line.productId} className="fresh-card flex gap-3 p-3">
              <Link
                to={`/product/${line.productId}`}
                className="h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-secondary/60"
                aria-label={line.product.name}
              >
                <ProductImage
                  product={line.product}
                  className="h-full w-full object-cover"
                />
              </Link>

              <div className="flex min-w-0 flex-1 flex-col">
                <div className="flex items-start justify-between gap-2">
                  <Link to={`/product/${line.productId}`} className="min-w-0">
                    <h3 className="line-clamp-1 text-sm font-semibold">{line.product.name}</h3>
                  </Link>
                  <button
                    type="button"
                    onClick={() => remove(line.productId)}
                    aria-label={`حذف ${line.product.name} من السلة`}
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-pill text-muted-foreground transition hover:bg-destructive-soft hover:text-destructive focus-visible:outline focus-visible:outline-2 focus-visible:outline-action"
                  >
                    <Trash2 size={17} aria-hidden="true" />
                  </button>
                </div>

                <p className="text-2xs text-muted-foreground">
                  {line.product.unitLabel} · {formatSar(line.product.priceHalalas)}
                </p>

                <div className="mt-auto flex items-center justify-between gap-2 pt-2">
                  <QuantityStepper
                    size="sm"
                    value={line.quantity}
                    step={line.product.step}
                    min={line.product.step}
                    onInc={() => setQty(line.productId, line.quantity + line.product.step)}
                    onDec={() => setQty(line.productId, line.quantity - line.product.step)}
                  />
                  <span className="font-bold tabular-nums text-primary">
                    {formatSar(line.lineTotalHalalas)}
                  </span>
                </div>
              </div>
            </div>
          ))}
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
          onClick={() => navigate({ to: "/checkout" })}
          className="h-12 w-full rounded-2xl bg-action font-bold text-action-foreground transition active:scale-[0.99] hover:bg-action-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
        >
          متابعة الدفع · {formatSar(totalHalalas)}
        </button>
      </StickyActionBar>
    </div>
  );
}