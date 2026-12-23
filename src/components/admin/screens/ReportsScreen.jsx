import { Suspense, lazy } from "react";
import { getRouteApi } from "@tanstack/react-router";
import { BarChart3, TrendingUp, Users, ShoppingBag } from "lucide-react";
import { PageHeader, StatCard } from "@/components/admin/AdminUi";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatSar } from "@/lib/money";

const LazySalesTrendChart = lazy(() =>
  import("@/components/admin/ReportsCharts").then((m) => ({ default: m.SalesTrendChart })),
);

const routeApi = getRouteApi("/admin/reports");

export function ReportsScreen() {
  const report = routeApi.useLoaderData();
  const { days } = routeApi.useSearch();
  const navigate = routeApi.useNavigate();

  const summary = report?.summary || {};
  const topProducts = report?.topProducts || [];
  const topCustomers = report?.topCustomers || [];
  const dailySeries = report?.dailySeries || [];

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: "لوحة التحكم", to: "/admin" }, { label: "التقارير" }]}
        title="التقارير والتحليلات"
        subtitle="أداء المبيعات والمنتجات والعملاء ومعدل التحويل"
        action={
          <Select
            value={String(days || 30)}
            onValueChange={(v) => navigate({ search: () => ({ days: Number(v) }) })}
          >
            <SelectTrigger className="w-40 min-h-[44px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="7">آخر 7 أيام</SelectItem>
              <SelectItem value="14">آخر 14 يوم</SelectItem>
              <SelectItem value="30">آخر 30 يوم</SelectItem>
              <SelectItem value="90">آخر 90 يوم</SelectItem>
            </SelectContent>
          </Select>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard
          label="مبيعات اليوم"
          value={formatSar(summary.todaySalesHalalas || 0)}
          hint={`${summary.todayOrders || 0} طلب اليوم`}
          icon={TrendingUp}
        />
        <StatCard
          label="مبيعات الأسبوع (٧ أيام)"
          value={formatSar(summary.weekSalesHalalas || 0)}
          hint={`${summary.weekOrders || 0} طلب`}
          tone="primary"
          icon={BarChart3}
        />
        <StatCard
          label="مبيعات الشهر (٣٠ يوم)"
          value={formatSar(summary.monthSalesHalalas || 0)}
          hint={`${summary.monthOrders || 0} طلب`}
          tone="success"
          icon={ShoppingBag}
        />
        <StatCard
          label="معدل التحويل"
          value={`${summary.conversionRate ?? 0}%`}
          hint={`${summary.activeCustomers || 0} من ${summary.totalCustomers || 0} عميل`}
          icon={Users}
        />
      </div>

      <section className="rounded-2xl border border-border bg-card p-5">
        <h2 className="font-bold text-base mb-4">منحنى المبيعات ({report?.days || 30} يوم)</h2>
        <Suspense
          fallback={<div className="h-56 rounded-xl bg-muted/50 animate-pulse" />}
        >
          <LazySalesTrendChart series={dailySeries} />
        </Suspense>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-2xl border border-border bg-card p-5 space-y-3">
          <h2 className="font-bold text-base">أكثر المنتجات مبيعاً</h2>
          {topProducts.length === 0 ? (
            <p className="text-sm text-muted-foreground py-8 text-center">
              لا توجد مبيعات منتجات مسجلة بعد.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[14px]">
                <thead className="bg-muted/50 text-muted-foreground">
                  <tr>
                    <th className="text-start font-semibold p-2.5">المنتج</th>
                    <th className="text-start font-semibold p-2.5">الكمية</th>
                    <th className="text-start font-semibold p-2.5">المبيعات</th>
                  </tr>
                </thead>
                <tbody>
                  {topProducts.map((p) => (
                    <tr key={p.productId} className="border-t border-border">
                      <td className="p-2.5 font-semibold">{p.name}</td>
                      <td className="p-2.5 tabular-nums">{p.totalQty}</td>
                      <td className="p-2.5 font-bold text-primary tabular-nums">
                        {formatSar(p.totalSalesHalalas)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-border bg-card p-5 space-y-3">
          <h2 className="font-bold text-base">أفضل العملاء</h2>
          {topCustomers.length === 0 ? (
            <p className="text-sm text-muted-foreground py-8 text-center">
              لا توجد طلبات عملاء مسجلة بعد.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[14px]">
                <thead className="bg-muted/50 text-muted-foreground">
                  <tr>
                    <th className="text-start font-semibold p-2.5">العميل</th>
                    <th className="text-start font-semibold p-2.5">الطلبات</th>
                    <th className="text-start font-semibold p-2.5">الإجمالي</th>
                  </tr>
                </thead>
                <tbody>
                  {topCustomers.map((c) => (
                    <tr key={c.customerId} className="border-t border-border">
                      <td className="p-2.5">
                        <p className="font-semibold">{c.name}</p>
                        {c.email && <p className="text-xs text-muted-foreground" dir="ltr">{c.email}</p>}
                      </td>
                      <td className="p-2.5 tabular-nums">{c.ordersCount}</td>
                      <td className="p-2.5 font-bold text-primary tabular-nums">
                        {formatSar(c.totalSalesHalalas)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
