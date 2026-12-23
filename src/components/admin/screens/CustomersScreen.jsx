import { useMemo, useState } from "react";
import { Link, getRouteApi } from "@tanstack/react-router";
import { Search, Users, ClipboardList } from "lucide-react";
import { AdminPagination, PageHeader, StatCard } from "@/components/admin/AdminUi";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatSar } from "@/lib/money";

const routeApi = getRouteApi("/admin/customers");
const PAGE_SIZE = 15;

export function CustomersScreen() {
  const { customers = [] } = routeApi.useLoaderData();
  const [q, setQ] = useState("");
  const [sortBy, setSortBy] = useState("sales_desc");
  const [page, setPage] = useState(1);

  const summary = useMemo(() => {
    const withOrders = customers.filter((c) => c.ordersCount > 0).length;
    const totalSales = customers.reduce((acc, c) => acc + Number(c.totalSalesHalalas || 0), 0);
    return {
      total: customers.length,
      withOrders,
      totalSales,
    };
  }, [customers]);

  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    const list = customers.filter((c) => {
      if (!t) return true;
      const hay = `${c.name || ""} ${c.email || ""} ${c.phone || ""} ${c.city || ""}`.toLowerCase();
      return hay.includes(t);
    });
    if (sortBy === "orders_desc") return [...list].sort((a, b) => b.ordersCount - a.ordersCount);
    if (sortBy === "recent") {
      return [...list].sort((a, b) => String(b.lastOrderAt || b.createdAt).localeCompare(String(a.lastOrderAt || a.createdAt)));
    }
    return [...list].sort((a, b) => b.totalSalesHalalas - a.totalSalesHalalas);
  }, [customers, q, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = useMemo(
    () => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filtered, safePage],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: "لوحة التحكم", to: "/admin" }, { label: "العملاء" }]}
        title="العملاء"
        subtitle={`${customers.length} عميل مسجّل`}
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <StatCard label="إجمالي العملاء" value={summary.total} icon={Users} />
        <StatCard label="عملاء لديهم طلبات" value={summary.withOrders} tone="primary" icon={ClipboardList} />
        <StatCard label="إجمالي مبيعات العملاء" value={formatSar(summary.totalSales)} tone="success" />
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="absolute top-1/2 -translate-y-1/2 start-3 text-muted-foreground" size={16} />
          <Input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder="ابحث بالاسم أو البريد أو الجوال أو المدينة..."
            className="ps-9"
          />
        </div>
        <Select value={sortBy} onValueChange={setSortBy}>
          <SelectTrigger className="sm:w-48"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="sales_desc">الأعلى مبيعات</SelectItem>
            <SelectItem value="orders_desc">الأكثر طلبات</SelectItem>
            <SelectItem value="recent">الأحدث نشاطاً</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-16 border border-dashed border-border rounded-2xl space-y-2">
          <Users className="mx-auto text-muted-foreground" size={32} />
          <p className="text-sm text-muted-foreground">لا يوجد عملاء مطابقون للبحث.</p>
        </div>
      ) : (
        <>
          {/* Mobile cards */}
          <div className="space-y-3 md:hidden">
            {paged.map((c) => (
              <div key={c.id} className="rounded-2xl border border-border bg-card p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-base truncate">{c.name}</p>
                    <p className="text-xs text-muted-foreground truncate" dir="ltr">{c.email}</p>
                  </div>
                  <span className="font-bold text-primary tabular-nums shrink-0">
                    {formatSar(c.totalSalesHalalas)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>الطلبات: <strong className="text-foreground tabular-nums">{c.ordersCount}</strong></span>
                  <span>
                    آخر طلب: {c.lastOrderAt ? new Date(c.lastOrderAt).toLocaleDateString("ar-SA") : "—"}
                  </span>
                </div>
                <Button asChild variant="outline" size="sm" className="w-full min-h-[40px]">
                  <Link to="/admin/orders" search={{ customer: c.id }}>
                    عرض الطلبات
                  </Link>
                </Button>
              </div>
            ))}
          </div>

          {/* Desktop 14px table */}
          <div className="hidden md:block overflow-x-auto rounded-2xl border border-border bg-card">
            <table className="w-full text-[14px]">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="text-start font-semibold p-3">العميل</th>
                  <th className="text-start font-semibold p-3">البريد / الجوال</th>
                  <th className="text-start font-semibold p-3">عدد الطلبات</th>
                  <th className="text-start font-semibold p-3">إجمالي المبيعات</th>
                  <th className="text-start font-semibold p-3">آخر طلب</th>
                  <th className="text-start font-semibold p-3">إجراء</th>
                </tr>
              </thead>
              <tbody>
                {paged.map((c) => (
                  <tr key={c.id} className="border-t border-border hover:bg-muted/20">
                    <td className="p-3">
                      <p className="font-semibold">{c.name}</p>
                      {c.city && <p className="text-xs text-muted-foreground">{c.city}</p>}
                    </td>
                    <td className="p-3">
                      <p dir="ltr" className="text-xs font-medium">{c.email}</p>
                      {c.phone && <p dir="ltr" className="text-xs text-muted-foreground tabular-nums">{c.phone}</p>}
                    </td>
                    <td className="p-3 font-semibold tabular-nums">{c.ordersCount}</td>
                    <td className="p-3 font-bold text-primary tabular-nums">{formatSar(c.totalSalesHalalas)}</td>
                    <td className="p-3 text-xs text-muted-foreground tabular-nums">
                      {c.lastOrderAt ? new Date(c.lastOrderAt).toLocaleDateString("ar-SA") : "لا يوجد"}
                    </td>
                    <td className="p-3">
                      <Button asChild variant="outline" size="sm" className="min-h-[36px]">
                        <Link to="/admin/orders" search={{ customer: c.id }}>
                          عرض الطلبات
                        </Link>
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <AdminPagination page={safePage} totalPages={totalPages} total={filtered.length} onPageChange={setPage} />
        </>
      )}
    </div>
  );
}
