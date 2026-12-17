import { createFileRoute, Link } from "@tanstack/react-router";
import { Package } from "lucide-react";
import { useOrders } from "@/lib/ordersContext";
import { formatSar } from "@/lib/money";
import { SubHeader } from "@/components/fresh/SubHeader";
import { EmptyState } from "@/components/fresh/EmptyState";
import { DemoBadge } from "@/components/fresh/DemoBadge";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import { RefreshIndicator } from "@/components/fresh/RefreshIndicator";

export const Route = createFileRoute("/_fresh/orders/")({
  ssr: false,
  head: () => ({ meta: [{ title: "FRESH — طلباتي" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: OrdersScreen,
});

const STATUS_LABELS = {
  placed: "تم الطلب",
  confirmed: "مؤكد",
  preparing: "قيد التجهيز",
  out_for_delivery: "خرج للتوصيل",
  delivered: "تم التوصيل",
};

function OrdersScreen() {
  const { orders } = useOrders();
  const { pull, refreshing } = usePullToRefresh(async () => {
    await new Promise((r) => setTimeout(r, 800));
  });

  return (
    <div>
      <SubHeader title="طلباتي" />
      <RefreshIndicator pull={pull} refreshing={refreshing} />
      {orders.length === 0 ? (
        <EmptyState
          icon={Package}
          title="لا توجد طلبات"
          message="ستظهر طلباتك هنا بعد إتمامها."
          action={
            <Link
              to="/"
              className="mt-2 bg-action text-action-foreground rounded-2xl px-6 h-11 inline-grid place-items-center font-bold"
            >
              تصفح المنتجات
            </Link>
          }
        />
      ) : (
        <div className="px-4 space-y-3 pt-2">
          {orders.map((o) => (
            <Link
              key={o.id}
              to={`/orders/${o.id}`}
              className="block bg-card border border-border rounded-2xl p-4 active:scale-[0.99] transition"
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm">{o.id}</span>
                <DemoBadge />
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                {o.date} · {o.items.length} منتجات
              </p>
              <div className="flex justify-between mt-2">
                <span className="text-sm text-muted-foreground">
                  {STATUS_LABELS[o.status] || o.status}
                </span>
                <span className="font-bold text-primary text-sm">
                  {formatSar(o.totalHalalas)}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}