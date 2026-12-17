import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Clock, MapPin, Phone, User } from "lucide-react";
import { DELIVERY_SLOTS, useCheckout } from "@/lib/checkoutContext";
import { SubHeader } from "@/components/fresh/SubHeader";
import { CheckoutSteps } from "@/components/fresh/CheckoutSteps";
import { StickyActionBar } from "@/components/fresh/StickyActionBar";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_fresh/checkout")({
  ssr: false,
  head: () => ({
    meta: [{ title: "FRESH — عنوان التوصيل" }, { name: "robots", content: "noindex, nofollow" }],
  }),
  component: CheckoutAddressScreen,
});

function CheckoutAddressScreen() {
  const { guestAddress, setGuestAddress } = useCheckout();
  const navigate = useNavigate();
  const [errors, setErrors] = useState({});

  const validateAndContinue = (e) => {
    e?.preventDefault?.();
    const nextErrors = {};
    if (!guestAddress.recipientName?.trim() || guestAddress.recipientName.trim().length < 2) {
      nextErrors.recipientName = "أدخل الاسم الكامل للمستلم";
    }
    const cleanPhone = (guestAddress.phone || "").trim();
    if (!/^05\d{8}$/.test(cleanPhone)) {
      nextErrors.phone = "أدخل رقم جوال سعودي صحيح يبدأ بـ 05 (10 أرقام)";
    }
    if (!guestAddress.district?.trim()) {
      nextErrors.district = "أدخل اسم الحي";
    }
    if (!guestAddress.details?.trim() || guestAddress.details.trim().length < 5) {
      nextErrors.details = "أدخل تفاصيل الشارع ورقم المبنى أو الشقة";
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    navigate({ to: "/checkout/review" });
  };

  return (
    <div className="pb-40 md:pb-28">
      <SubHeader title="إتمام الطلب كضيف" subtitle="بيانات المستلم وعنوان التوصيل" />

      <div className="mt-2 rounded-2xl border border-border bg-card p-4">
        <CheckoutSteps current={0} />
      </div>

      <form onSubmit={validateAndContinue} className="mt-4 space-y-4">
        <div className="fresh-card space-y-4 p-4 md:p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="guest-name" className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                <User size={14} className="text-action" aria-hidden="true" />
                الاسم الكامل *
              </label>
              <input
                id="guest-name"
                value={guestAddress.recipientName}
                onChange={(e) => setGuestAddress({ recipientName: e.target.value })}
                placeholder="مثال: سارة الشمري"
                className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm focus:border-action focus:outline-none focus:ring-2 focus:ring-action/20"
              />
              {errors.recipientName && (
                <p className="text-xs text-destructive">{errors.recipientName}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="guest-phone" className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                <Phone size={14} className="text-action" aria-hidden="true" />
                رقم الجوال السعودي *
              </label>
              <input
                id="guest-phone"
                type="tel"
                dir="ltr"
                inputMode="numeric"
                maxLength={10}
                value={guestAddress.phone}
                onChange={(e) =>
                  setGuestAddress({ phone: e.target.value.replace(/[^\d]/g, "").slice(0, 10) })
                }
                placeholder="05XXXXXXXX"
                className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm tabular-nums focus:border-action focus:outline-none focus:ring-2 focus:ring-action/20"
              />
              {errors.phone && <p className="text-xs text-destructive">{errors.phone}</p>}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="guest-city" className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                <MapPin size={14} className="text-action" aria-hidden="true" />
                المدينة *
              </label>
              <select
                id="guest-city"
                value={guestAddress.city}
                onChange={(e) => setGuestAddress({ city: e.target.value })}
                className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm focus:border-action focus:outline-none focus:ring-2 focus:ring-action/20"
              >
                <option value="الرياض">الرياض (توصيل مبرد متاح)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="guest-district" className="text-xs font-bold text-foreground">
                الحي *
              </label>
              <input
                id="guest-district"
                value={guestAddress.district}
                onChange={(e) => setGuestAddress({ district: e.target.value })}
                placeholder="مثال: الياسمين / الملقا / النرجس"
                className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm focus:border-action focus:outline-none focus:ring-2 focus:ring-action/20"
              />
              {errors.district && <p className="text-xs text-destructive">{errors.district}</p>}
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="guest-details" className="text-xs font-bold text-foreground">
              تفاصيل العنوان (الشارع، رقم المبنى أو الشقة) *
            </label>
            <input
              id="guest-details"
              value={guestAddress.details}
              onChange={(e) => setGuestAddress({ details: e.target.value })}
              placeholder="مثال: شارع أنس بن مالك، مبنى 14، شقة 3"
              className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm focus:border-action focus:outline-none focus:ring-2 focus:ring-action/20"
            />
            {errors.details && <p className="text-xs text-destructive">{errors.details}</p>}
          </div>
        </div>

        <div className="fresh-card space-y-3 p-4 md:p-5">
          <p className="flex items-center gap-1.5 text-sm font-bold text-foreground">
            <Clock size={16} className="text-action" aria-hidden="true" />
            اختر فترة التوصيل المبرد
          </p>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {DELIVERY_SLOTS.map((slot) => {
              const active = (guestAddress.deliverySlot || "evening") === slot.id;
              return (
                <button
                  key={slot.id}
                  type="button"
                  onClick={() => setGuestAddress({ deliverySlot: slot.id })}
                  aria-pressed={active}
                  className={cn(
                    "rounded-xl border px-3.5 py-3 text-start text-sm font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-action",
                    active
                      ? "border-action bg-action/5 font-bold text-primary ring-1 ring-action"
                      : "border-border bg-background text-muted-foreground hover:border-action/40",
                  )}
                >
                  {slot.label}
                </button>
              );
            })}
          </div>
        </div>

        <StickyActionBar>
          <button
            type="submit"
            className="h-12 w-full rounded-2xl bg-action font-bold text-action-foreground transition active:scale-[0.99] hover:bg-action-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
          >
            متابعة لمراجعة الطلب
          </button>
        </StickyActionBar>
      </form>
    </div>
  );
}