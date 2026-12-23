import { useMemo } from "react";
import { Link, getRouteApi } from "@tanstack/react-router";
import {
  AlertTriangle,
  PackageX,
  CalendarClock,
  ClipboardList,
  Plus,
  Settings,
  BarChart3,
  Package,
  Users,
} from "lucide-react";
import { formatSar } from "@/lib/money";
import { PageHeader, StatCard, StatusBadge } from "@/components/admin/AdminUi";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/AuthContext";
import { hasPermission, PERMISSIONS } from "@/lib/rbac";

const routeApi = getRouteApi("/admin/");

export function DashboardScreen() {
  const { stats, recentOrders } = routeApi.useLoaderData();
  const { user } = useAuth();
  const { products, orders } = stats;

  const canCreateProduct = hasPermission(user, PERMISSIONS.PRODUCTS_CREATE);
  const canViewOrders = hasPermission(user, PERMISSIONS.ORDERS_VIEW);
  const canEditSettings = hasPermission(user, PERMISSIONS.SETTINGS_EDIT);

  const kpiCards = useMemo(
    () => [
      { label: "إجمالي المنتجات", value: products.total, hint: `${products.active} نشط`, icon: Package },
      { label: "نفد المخزون", value: products.outOfStock, tone: "danger", icon: PackageX },
      { label: "مخزون منخفض", value: products.lowStock, tone: "warning", icon: AlertTriangle },
      { label: "إجمالي الطلبات", value: orders.total, hint: `${orders.newOrders} جديد`, icon: ClipboardList },
      { label: "مبيعات إجمالية", value: formatSar(orders.totalSales), tone: "primary", icon: BarChart3 },
      { label: "طلبات جديدة", value: orders.newOrders, icon: ClipboardList },
      { label: "بانتظار التجهيز", value: orders.awaitingPrep, tone: "warning", icon: ClipboardList },
      { label: "قرب انتهاء الصلاحية", value: products.expiringSoon.length, tone: "warning", icon: CalendarClock },
    ],
    [products, orders],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: "لوحة التحكم" }]}
        title="لوحة التحكم"
        subtitle="نظرة عامة على المتجر والمخزون والطلبات"
        action={
          <>
            {canCreateProduct && (
              <Button asChild size="sm" className="min-h-[44px] gap-1.5">
                <Link to="/admin/products/new">
                  <Plus size={16} /> منتج جديد
                </Link>
              </Button>
            )}
            {canViewOrders && (
              <Button asChild variant="outline" size="sm" className="min-h-[44px] gap-1.5">
                <Link to="/admin/reports">
                  <BarChart3 size={16} /> التقارير
                </Link>
              </Button>
            )}
            {canEditSettings && (
              <Button asChild variant="outline" size="sm" className="min-h-[44px] gap-1.5">
                <Link to="/admin/settings">
                  <Settings size={16} /> إعدادات المتجر
                </Link>
              </Button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
        {kpiCards.map((card) => (
          <StatCard
            key={card.label}
            label={card.label}
            value={card.value}
            hint={card.hint}
            tone={card.tone}
            icon={card.icon}
          />
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <AlertList
          title="منتجات نفد المخزون"
          icon={PackageX}
          tone="danger"
          items={products.outOfStockItems}
          empty="لا توجد منتجات نفدت من المخزون."
          render={(p) => (
            <Link to={`/admin/products/${p.id}`} className="flex items-center justify-between hover:underline">
              <span>{p.name}</span>
              <span className="text-xs font-semibold text-destructive">تعديل المخزون</span>
            </Link>
          )}
        />
        <AlertList
          title="مخزون منخفض"
          icon={AlertTriangle}
          tone="warning"
          items={products.lowStockItems}
          empty="لا توجد منتجات بمخزون منخفض."
          render={(p) => (
            <Link to={`/admin/products/${p.id}`} className="flex items-center justify-between hover:underline">
              <span>{p.name}</span>
              <span className="text-xs font-bold tabular-nums">{p.stock} متبقي</span>
            </Link>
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
              <span>{p.name}</span>
              <span className="text-xs font-bold tabular-nums">{p.expiryDate}</span>
            </span>
          )}
        />
        <div className="rounded-2xl border border-border bg-card p-4">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <ClipboardList size={18} className="text-primary" />
              <p className="font-bold text-sm">أحدث الطلبات</p>
            </div>
            {canViewOrders && (
              <Link to="/admin/customers" className="text-xs text-primary hover:underline inline-flex items-center gap-1">
                <Users size={13} /> العملاء
              </Link>
            )}
          </div>
          {recentOrders.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6 text-center">
              لا توجد طلبات بعد. يمكنك إضافة طلبات تجريبية من صفحة الطلبات.
            </p>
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
                    <span className="font-bold text-sm text-primary tabular-nums">
                      {formatSar(o.totalHalalas)}
                    </span>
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
