import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { MapPin, Plus, Check } from "lucide-react";
import { toast } from "sonner";
import { DEMO_ADDRESSES } from "@/lib/demoData";
import { useCheckout } from "@/lib/checkoutContext";
import { SubHeader } from "@/components/fresh/SubHeader";
import { CheckoutSteps } from "@/components/fresh/CheckoutSteps";
import { StickyActionBar } from "@/components/fresh/StickyActionBar";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_fresh/checkout")({
  head: () => ({ meta: [{ title: "FRESH — عنوان التوصيل" }] }),
  component: CheckoutAddressScreen,
});

function CheckoutAddressScreen() {
  const { addressId, setAddressId } = useCheckout();
  const navigate = useNavigate();

  return (
    <div className="pb-40 md:pb-28">
      <SubHeader title="إتمام الطلب" subtitle="عنوان التوصيل" />

      <div className="mt-2 rounded-2xl border border-border bg-card p-4">
        <CheckoutSteps current={0} />
      </div>

      <div className="mt-4 space-y-3">
        {DEMO_ADDRESSES.map((address) => {
          const active = addressId === address.id;
          return (
            <button
              key={address.id}
              type="button"
              onClick={() => setAddressId(address.id)}
              aria-pressed={active}
              className={cn(
                "flex w-full items-start gap-3 rounded-2xl border bg-card p-4 text-start transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-action",
                active
                  ? "border-action ring-1 ring-action"
                  : "border-border hover:border-action/40"
              )}
            >
              <span
                className={cn(
                  "mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-pill",
                  active ? "bg-action/10 text-action" : "bg-secondary text-muted-foreground"
                )}
              >
                <MapPin size={18} aria-hidden="true" />
              </span>
              <div className="flex-1">
                <p className="font-bold">{address.label}</p>
                <p className="text-sm text-muted-foreground">{address.details}</p>
                <p className="text-2xs text-muted-foreground">{address.city}</p>
              </div>
              {active && <Check className="mt-1 text-action" size={20} aria-hidden="true" />}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => toast.info("إضافة عنوان غير متاحة في الوضع التجريبي")}
          className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-border p-4 text-sm text-muted-foreground transition hover:border-action/40 hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-action"
        >
          <Plus size={18} aria-hidden="true" /> إضافة عنوان جديد
        </button>
      </div>

      <StickyActionBar>
        <button
          type="button"
          onClick={() => navigate({ to: "/checkout/review" })}
          className="h-12 w-full rounded-2xl bg-action font-bold text-action-foreground transition active:scale-[0.99] hover:bg-action-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
        >
          متابعة
        </button>
      </StickyActionBar>
    </div>
  );
}