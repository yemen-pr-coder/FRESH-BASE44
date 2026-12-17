import { createFileRoute, Link } from "@tanstack/react-router";
import { Package } from "lucide-react";
import { useOrders } from "@/lib/ordersContext";
import { formatSar } from "@/lib/money";
import { SubHeader } from "@/components/fresh/SubHeader";
import { OrderTimeline } from "@/components/fresh/OrderTimeline";
import { EmptyState } from "@/components/fresh/EmptyState";
import { DemoBadge } from "@/components/fresh/DemoBadge";

export const Route = createFileRoute("/_fresh/orders/$orderId")({
  ssr: false,
  head: () => ({ meta: [{ title: "FRESH — تفاصيل الطلب" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: OrderDetailsScreen,
});

function OrderDetailsScreen() {
  const { orderId } = Route.useParams();
  const { getById } = useOrders();
  const order = getById(orderId);

  if (!order) {
    return (
      <div>
        <SubHeader title="تفاصيل الطلب" />
        <EmptyState icon={Package} title="الطلب غير موجود" />
      </div>
    );
  }

  return (
    <div className="pb-8">
      <SubHeader title={`طلب ${order.id}`} />
      <div className="px-4 space-y-4 pt-2">
        <div className="flex items-center gap-2">
          <DemoBadge />
          <span className="text-xs text-muted-foreground">{order.date}</span>
        </div>

        <div className="bg-card border border-border rounded-2xl p-4 space-y-3 select-text">
          <p className="font-bold text-sm">المنتجات</p>
          {order.items.map((it, i) => (
            <div key={i} className="flex justify-between text-sm">
              <span className="text-muted-foreground">
                {it.name} × {it.quantity}
              </span>
              <span>{formatSar(it.lineTotalHalalas)}</span>
            </div>
          ))}
          <div className="border-t border-border pt-2 flex justify-between font-bold text-base">
            <span>الإجمالي</span>
            <span className="text-primary">{formatSar(order.totalHalalas)}</span>
          </div>
        </div>

        <div className="bg-card border border-border rounded-2xl p-4">
          <p className="font-bold text-sm mb-3">حالة الطلب</p>
          <OrderTimeline timeline={order.timeline} />
        </div>

        <Link to="/orders" className="block text-center text-sm text-action font-semibold">
          العودة لطلباتي
        </Link>
      </div>
    </div>
  );
}