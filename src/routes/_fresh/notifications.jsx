import { useEffect } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Bell, Mail, Phone, MapPin, Tag, Package } from "lucide-react";
import {
  storeSettingsQueryOptions,
  storefrontPromotionsQueryOptions,
} from "@/lib/storefrontQueries";
import { useOrders } from "@/lib/ordersContext";
import { ORDER_STATUS_LABELS } from "@/components/fresh/StatusPill";
import { formatDate } from "@/lib/dates";
import { SubHeader } from "@/components/fresh/SubHeader";
import { PageError } from "@/components/fresh/PageError";

export const Route = createFileRoute("/_fresh/notifications")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "FRESH — الإشعارات والدعم" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  loader: async ({ context }) => {
    const [storeSettings, promotions] = await Promise.all([
      context.queryClient.ensureQueryData(storeSettingsQueryOptions()),
      context.queryClient.ensureQueryData(storefrontPromotionsQueryOptions()),
    ]);
    return { storeSettings, promotions };
  },
  errorComponent: PageError,
  component: NotificationsScreen,
});

function NotificationsScreen() {
  const { storeSettings, promotions } = Route.useLoaderData();
  const { orders, ensureOrdersLoaded } = useOrders();
  useEffect(() => {
    void ensureOrdersLoaded();
  }, [ensureOrdersLoaded]);
  const recentOrders = (orders || []).slice(0, 3);
  const activePromos = (promotions || []).slice(0, 5);

  const safeTel = String(storeSettings?.phone || "").replace(/[^\d+]/g, "");
  const safeEmail = String(storeSettings?.email || "").trim();

  return (
    <div className="pb-8">
      <SubHeader title="الإشعارات والدعم" />
      <div className="px-4 pt-2 space-y-4">
        {recentOrders.length > 0 && (
          <div className="space-y-2.5">
            <p className="text-xs font-bold text-muted-foreground px-1">تحديثات طلباتك</p>
            {recentOrders.map((o) => (
              <Link
                key={o.id || o.code}
                to="/orders/$orderId"
                params={{ orderId: o.code || o.id }}
                className="bg-card border border-border rounded-2xl p-4 flex gap-3 hover:border-action/40 transition"
              >
                <div className="w-10 h-10 rounded-full bg-action/10 grid place-items-center text-action shrink-0">
                  <Package size={18} aria-hidden="true" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-sm">
                    حالة الطلب <span className="tabular-nums">{o.code || o.id}</span>
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    الحالة الحالية: {ORDER_STATUS_LABELS[o.status] || o.status}
                  </p>
                  <p className="text-2xs text-muted-foreground mt-1">
                    {formatDate(o.updated_date || o.created_date)}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}

        <div className="space-y-2.5">
          <p className="text-xs font-bold text-muted-foreground px-1">العروض والتنبيهات</p>
          {activePromos.length > 0 ? (
            activePromos.map((promo) => (
              <div key={promo.id} className="bg-card border border-border rounded-2xl p-4 flex gap-3">
                <div className="w-10 h-10 rounded-full bg-action/10 grid place-items-center text-action shrink-0">
                  <Tag size={18} aria-hidden="true" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-sm">
                    {promo.title}
                    {promo.discountPercent ? ` · خصم ${promo.discountPercent}٪` : ""}
                  </p>
                  {promo.subtitle && (
                    <p className="text-xs text-muted-foreground mt-0.5">{promo.subtitle}</p>
                  )}
                </div>
              </div>
            ))
          ) : (
            <div className="bg-card border border-border rounded-2xl p-4 flex gap-3">
              <div className="w-10 h-10 rounded-full bg-secondary grid place-items-center text-muted-foreground shrink-0">
                <Bell size={18} aria-hidden="true" />
              </div>
              <div className="flex-1">
                <p className="font-bold text-sm">لا توجد تنبيهات جديدة</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  ستظهر هنا آخر العروض وتحديثات حالة طلباتك.
                </p>
              </div>
            </div>
          )}
        </div>

        <div className="bg-card border border-border rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <p className="font-bold text-sm">تواصل معنا</p>
            <span className="text-2xs font-semibold text-muted-foreground">
              {storeSettings?.isOpen === false ? "مغلق حالياً" : "مفتوح الآن"}
            </span>
          </div>

          {storeSettings?.phone && (
            <a
              href={safeTel ? `tel:${safeTel}` : undefined}
              className="flex items-center gap-3 rounded-xl p-1.5 -mx-1.5 hover:bg-secondary/50 transition"
            >
              <div className="w-10 h-10 rounded-full bg-action/10 grid place-items-center text-action shrink-0">
                <Phone size={18} aria-hidden="true" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold">الهاتف وخدمة العملاء</p>
                <p className="text-xs text-muted-foreground tabular-nums" dir="ltr">
                  {storeSettings.phone}
                </p>
              </div>
            </a>
          )}

          {safeEmail && (
            <a
              href={`mailto:${safeEmail}`}
              className="flex items-center gap-3 rounded-xl p-1.5 -mx-1.5 hover:bg-secondary/50 transition"
            >
              <div className="w-10 h-10 rounded-full bg-action/10 grid place-items-center text-action shrink-0">
                <Mail size={18} aria-hidden="true" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold">البريد الإلكتروني</p>
                <p className="text-xs text-muted-foreground truncate" dir="ltr">
                  {safeEmail}
                </p>
              </div>
            </a>
          )}

          <div className="flex items-center gap-3 pt-1 border-t border-border/60">
            <div className="w-10 h-10 rounded-full bg-secondary grid place-items-center text-muted-foreground shrink-0">
              <MapPin size={18} aria-hidden="true" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold">
                ساعات العمل: {storeSettings?.openingHours || "٨ص – ١٢م يومياً"}
              </p>
              {storeSettings?.addressLine && (
                <p className="text-2xs text-muted-foreground mt-0.5">
                  {storeSettings.addressLine}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}