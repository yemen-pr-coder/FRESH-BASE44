import { useEffect, useState } from "react";
import { Link, getRouteApi } from "@tanstack/react-router";
import { Search, ClipboardList, ChevronRight, ChevronLeft } from "lucide-react";
import { PageHeader, StatusBadge } from "@/components/admin/AdminUi";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatSar } from "@/lib/money";

const routeApi = getRouteApi("/admin/orders/");

export function OrdersScreen() {
  const { ordersPage } = routeApi.useLoaderData();
  const { q: searchQ, status } = routeApi.useSearch();
  const navigate = routeApi.useNavigate();

  const [qInput, setQInput] = useState(searchQ || "");

  useEffect(() => {
    setQInput(searchQ || "");
  }, [searchQ]);

  const items = ordersPage?.items || [];
  const currentPage = ordersPage?.page || 1;
  const totalPages = ordersPage?.totalPages || 1;
  const total = ordersPage?.total ?? items.length;

  const updateSearch = (patch) => {
    navigate({
      search: (prev) => ({
        page: patch.page ?? 1,
        status: patch.status ?? prev.status ?? "all",
        q: patch.q ?? prev.q ?? "",
      }),
    });
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    updateSearch({ q: qInput.trim(), page: 1 });
  };

  return (
    <div>
      <PageHeader
        title="الطلبات"
        subtitle={`${total} طلب إجمالاً · صفحة ${currentPage} من ${totalPages}`}
      />

      <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-2 mb-4">
        <div className="relative flex-1">
          <Search className="absolute top-1/2 -translate-y-1/2 start-3 text-muted-foreground" size={16} />
          <Input
            value={qInput}
            onChange={(e) => setQInput(e.target.value)}
            placeholder="ابحث برقم الطلب أو اسم العميل..."
            className="ps-9"
          />
        </div>
        <Select
          value={status || "all"}
          onValueChange={(val) => updateSearch({ status: val, q: qInput.trim(), page: 1 })}
        >
          <SelectTrigger className="sm:w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل الحالات</SelectItem>
            <SelectItem value="placed">تم الطلب</SelectItem>
            <SelectItem value="confirmed">مؤكد</SelectItem>
            <SelectItem value="preparing">قيد التجهيز</SelectItem>
            <SelectItem value="out_for_delivery">خرج للتوصيل</SelectItem>
            <SelectItem value="delivered">تم التوصيل</SelectItem>
            <SelectItem value="cancelled">ملغي</SelectItem>
          </SelectContent>
        </Select>
        <Button type="submit" variant="outline" className="min-h-[40px]">
          بحث
        </Button>
      </form>

      {items.length === 0 ? (
        <div className="text-center py-16 border border-dashed border-border rounded-2xl">
          <ClipboardList className="mx-auto text-muted-foreground mb-2" size={32} />
          <p className="text-sm text-muted-foreground">
            {total === 0 && !searchQ && status === "all"
              ? "لا توجد طلبات بعد. ستظهر الطلبات الحقيقية هنا بعد إتمام العملاء للشراء."
              : "لا توجد طلبات مطابقة."}
          </p>
        </div>
      ) : (
        <>
          <div className="space-y-2">
            {items.map((o) => (
              <Link
                key={o.id}
                to={`/admin/orders/${o.id}`}
                className="block rounded-2xl border border-border bg-card p-4 hover:bg-muted/50 transition"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold">{o.code || o.id}</span>
                  <StatusBadge status={o.status} />
                </div>
                <div className="flex items-center justify-between mt-2 text-sm text-muted-foreground">
                  <span>
                    {o.customerName || "عميل"} · {o.items?.length || 0} منتجات
                  </span>
                  <span className="font-bold text-primary text-base">{formatSar(o.totalHalalas)}</span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {o.city || ""} {o.addressLabel ? `· ${o.addressLabel}` : ""}
                </p>
              </Link>
            ))}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between gap-3 mt-5 pt-4 border-t border-border">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={currentPage <= 1}
                onClick={() => updateSearch({ page: currentPage - 1 })}
                className="min-h-[40px] gap-1"
              >
                <ChevronRight size={16} /> السابق
              </Button>
              <span className="text-xs font-medium text-muted-foreground">
                صفحة {currentPage} من {totalPages}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={currentPage >= totalPages}
                onClick={() => updateSearch({ page: currentPage + 1 })}
                className="min-h-[40px] gap-1"
              >
                التالي <ChevronLeft size={16} />
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
