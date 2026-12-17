import { createFileRoute, Link, useLocation } from "@tanstack/react-router";
import { CheckCircle2 } from "lucide-react";
import { useOrders } from "@/lib/ordersContext";
import { formatSar } from "@/lib/money";
import { StatusPill } from "@/components/fresh/StatusPill";
import { DemoBadge } from "@/components/fresh/DemoBadge";

export const Route = createFileRoute("/_fresh/order/confirm")({
  ssr: false,
  head: () => ({
    meta: [{ title: "FRESH — تأكيد الطلب" }, { name: "robots", content: "noindex, nofollow" }],
  }),
  component: ConfirmScreen,
});

function ConfirmScreen() {
  const location = useLocation();
  const { getById, orders } = useOrders();
  const orderId = location.state?.orderId;
  const order = (orderId && getById(orderId)) || orders[0];

  return (
    <div className="mx-auto max-w-content py-10 text-center">
      <div className="mx-auto grid h-20 w-20 place-items-center rounded-pill bg-success-soft text-success">
        <CheckCircle2 size={40} aria-hidden="true" />
      </div>

      <h1 className="mt-5 font-heading text-2xl font-bold">تم استلام طلبك</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        سنؤكد الطلب ونجهّزه، وسيظهر تحديث الحالة في صفحة طلباتي.
      </p>

      {order && (
        <div className="fresh-card mx-auto mt-6 max-w-md space-y-3 p-4 text-start">
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">رقم الطلب</span>
            <span className="font-bold tabular-nums">{order.id}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">الحالة</span>
            <StatusPill status={order.status} />
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">عدد المنتجات</span>
            <span className="tabular-nums">{order.items.length}</span>
          </div>
          <div className="flex items-center justify-between border-t border-border pt-3 text-base font-bold">
            <span>الإجمالي</span>
            <span className="tabular-nums text-primary">{formatSar(order.totalHalalas)}</span>
          </div>
          {!order.entityId && (
            <div className="flex items-center gap-2 pt-1">
              <DemoBadge />
              <span className="text-2xs text-muted-foreground">طلب تجريبي من السجل المحلي</span>
            </div>
          )}
        </div>
      )}

      <div className="mx-auto mt-6 flex max-w-md flex-col gap-2">
        <Link
          to="/orders"
          className="grid h-12 place-items-center rounded-2xl bg-action font-bold text-action-foreground transition hover:bg-action-hover"
        >
          عرض طلباتي
        </Link>
        <Link
          to="/"
          className="grid h-12 place-items-center rounded-2xl border border-border font-bold transition hover:bg-secondary"
        >
          متابعة التسوق
        </Link>
      </div>
    </div>
  );
}