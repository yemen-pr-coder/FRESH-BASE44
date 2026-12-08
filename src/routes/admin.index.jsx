import { createFileRoute, Link } from "@tanstack/react-router";
import { Package, AlertTriangle, PackageX, CalendarClock, ClipboardList, Loader2 } from "lucide-react";
import { adminDashboardStats, adminListOrders } from "@/lib/server-fns";
import { formatSar } from "@/lib/money";
import { PageHeader, StatCard, StatusBadge, STATUS_LABELS } from "@/components/admin/AdminUi";

export const Route = createFileRoute("/admin/")({
  head: () => ({ meta: [{ title: "FRESH — لوحة التحكم" }] }),
  loader: async () => {
    const [stats, recentOrders] = await Promise.all([
      adminDashboardStats(),
      adminListOrders(),
    ]);
    return { stats, recentOrders: recentOrders.slice(0, 5) };
  },
  component: DashboardScreen,
});

function DashboardScreen() {
  const { stats, recentOrders } = Route.useLoaderData();
  const { products, orders } = stats;

  return (
    <div>
      <PageHeader title="لوحة التحكم" subtitle="نظرة عامة على المتجر والمخزون والطلبات" />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="إجمالي المنتجات" value={products.total} hint={`${products.active} نشط`} />
        <StatCard label="نفد المخزون" value={products.outOfStock} tone="danger" />
        <StatCard label="مخزون منخفض" value={products.lowStock} tone="warning" />
        <StatCard label="إجمالي الطلبات" value={orders.total} hint={`${orders.newOrders} جديد`} />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-3">
        <StatCard label="مبيعات إجمالية" value={formatSar(orders.totalSales)} tone="primary" />
        <StatCard label="طلبات جديدة" value={orders.newOrders} />
        <StatCard label="بانتظار التجهيز" value={orders.awaitingPrep} tone="warning" />
        <StatCard label="قرب انتهاء الصلاحية" value={products.expiringSoon.length} tone="warning" />
      </div>

      <div className="grid lg:grid-cols-2 gap-4 mt-6">
        <AlertList
          title="منتجات نفد المخزون"
          icon={PackageX}
          tone="danger"
          items={products.outOfStockItems}
          empty="لا توجد منتجات نفدت من المخزون."
          render={(p) => <span>{p.name}</span>}
        />
        <AlertList
          title="مخزون منخفض"
          icon={AlertTriangle}
          tone="warning"
          items={products.lowStockItems}
          empty="لا توجد منتجات بمخزون منخفض."
          render={(p) => (
            <span className="flex items-center justify-between">
              {p.name}
              <span className="text-xs font-bold">{p.stock} متبقي</span>
            </span>
          )}
        />
        <AlertList
          title="قرب انتهاء الصلاحية (٣ أيام)"
          icon={CalendarClock}
          tone="warning"
          items={products.expiringSoon}
          empty="لا توجد منتجات قاربت على الانتهاء."
          render={(p) => (
            <span className="flex items-center justify-between">
              {p.name}
              <span className="text-xs font-bold">{p.expiryDate}</span>
            </span>
          )}
        />
        <div className="rounded-2xl border border-border bg-card p-4">
          <div className="flex items-center gap-2 mb-3">
            <ClipboardList size={18} className="text-primary" />
            <p className="font-bold text-sm">أحدث الطلبات</p>
          </div>
          {recentOrders.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6 text-center">لا توجد طلبات بعد. ستظهر الطلبات الحقيقية هنا بعد إتمام العملاء للشراء.</p>
          ) : (
            <div className="space-y-2">
              {recentOrders.map((o) => (
                <Link
                  key={o.id}
                  to={`/admin/orders/${o.id}`}
                  className="flex items-center justify-between rounded-xl border border-border p-3 hover:bg-muted transition"
                >
                  <div>
                    <p className="font-semibold text-sm">{o.code || o.id}</p>
                    <p className="text-xs text-muted-foreground">{o.items?.length || 0} منتجات</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm text-primary">{formatSar(o.totalHalalas)}</span>
                    <StatusBadge status={o.status} />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function AlertList({ title, icon: Icon, tone, items, empty, render }) {
  const tones = { danger: "text-destructive", warning: "text-accent" };
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <div className="flex items-center gap-2 mb-3">
        <Icon size={18} className={tones[tone]} />
        <p className="font-bold text-sm">{title}</p>
      </div>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground py-4 text-center">{empty}</p>
      ) : (
        <div className="space-y-2">
          {items.map((p) => (
            <div key={p.id} className="rounded-xl border border-border p-3 text-sm">
              {render(p)}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}