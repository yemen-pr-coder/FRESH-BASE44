import { useEffect, useState } from "react";
import { Link, getRouteApi, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Search, ClipboardList, Sparkles, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { adminSeedDemoOrders } from "@/lib/server-fns";
import { AdminPagination, PageHeader, ReturnInspectionBadge, StatusBadge } from "@/components/admin/AdminUi";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatSar } from "@/lib/money";
import { useAuth } from "@/lib/AuthContext";
import { hasPermission, PERMISSIONS } from "@/lib/rbac";

const routeApi = getRouteApi("/admin/orders/");

export function OrdersScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const canManageOrders = hasPermission(user, PERMISSIONS.ORDERS_MANAGE);
  const { ordersPage } = routeApi.useLoaderData();
  const { q: searchQ, status, customer } = routeApi.useSearch();
  const navigate = routeApi.useNavigate();
  const seedOrdersFn = useServerFn(adminSeedDemoOrders);

  const [qInput, setQInput] = useState(searchQ || "");
  const [seeding, setSeeding] = useState(false);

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
        customer: patch.customer !== undefined ? patch.customer : prev.customer ?? "",
      }),
    });
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    updateSearch({ q: qInput.trim(), page: 1 });
  };

  const handleSeedDemo = async () => {
    setSeeding(true);
    try {
      const res = await seedOrdersFn();
      if (res?.createdCount > 0) {
        toast.success(`تمت إضافة ${res.createdCount} طلبات تجريبية بنجاح`);
      } else {
        toast.info("الطلبات التجريبية مضافة مسبقاً");
      }
      router.invalidate();
    } catch (err) {
      toast.error(err?.message || "تعذر إضافة الطلبات التجريبية");
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        breadcrumbs={[{ label: "لوحة التحكم", to: "/admin" }, { label: "الطلبات" }]}
        title="الطلبات"
        subtitle={`${total} طلب إجمالاً · صفحة ${currentPage} من ${totalPages}`}
        action={
          canManageOrders ? (
            <Button
              type="button"
              variant="outline"
              onClick={handleSeedDemo}
              disabled={seeding}
              className="min-h-[44px] gap-1.5"
            >
              {seeding ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
              إضافة طلبات تجريبية
            </Button>
          ) : null
        }
      />

      {customer && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/25 bg-secondary/40 px-3 py-2 text-sm">
          <span>تصفية حسب عميل محدد</span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => updateSearch({ customer: "", page: 1 })}
            className="gap-1 h-8"
          >
            <X size={14} /> إزالة الفلتر
          </Button>
        </div>
      )}

      <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="absolute top-1/2 -translate-y-1/2 start-3 text-muted-foreground" size={16} />
          <Input
            value={qInput}
            onChange={(e) => setQInput(e.target.value)}
            placeholder="ابحث برقم الطلب أو اسم العميل أو الجوال..."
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
            <SelectItem value="needs_review">يحتاج مراجعة</SelectItem>
            <SelectItem value="confirmed">مؤكد</SelectItem>
            <SelectItem value="preparing">قيد التجهيز</SelectItem>
            <SelectItem value="ready_for_delivery">جاهز للتوصيل</SelectItem>
            <SelectItem value="out_for_delivery">خرج للتوصيل</SelectItem>
            <SelectItem value="delivered">تم التوصيل</SelectItem>
            <SelectItem value="failed_delivery">تعذر التوصيل</SelectItem>
            <SelectItem value="returned">مرتجع</SelectItem>
            <SelectItem value="cancelled">ملغي</SelectItem>
          </SelectContent>
        </Select>
        <Button type="submit" variant="outline" className="min-h-[40px]">
          بحث
        </Button>
      </form>

      {items.length === 0 ? (
        <div className="text-center py-16 border border-dashed border-border rounded-2xl space-y-3">
          <ClipboardList className="mx-auto text-muted-foreground" size={32} />
          <p className="text-sm text-muted-foreground">
            {total === 0 && !searchQ && status === "all" && !customer
              ? "لا توجد طلبات بعد. يمكنك استخدام زر «إضافة طلبات تجريبية» أعلاه لبدء المعاينة."
              : "لا توجد طلبات مطابقة."}
          </p>
        </div>
      ) : (
        <>
          {/* Mobile cards */}
          <div className="space-y-2.5 md:hidden">
            {items.map((o) => (
              <Link
                key={o.id}
                to={`/admin/orders/${o.id}`}
                className="block rounded-2xl border border-border bg-card p-4 hover:bg-muted/40 transition"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold">{o.code || o.id}</span>
                  <div className="flex flex-wrap items-center gap-1">
                    <StatusBadge status={o.status} />
                    {o.status === "returned" && (
                      <ReturnInspectionBadge inspectionStatus={o.returnInspectionStatus} />
                    )}
                  </div>
                </div>
                <div className="flex items-center justify-between mt-2 text-sm text-muted-foreground">
                  <span>
                    {o.customerName || "عميل"} · {o.items?.length || 0} منتجات
                  </span>
                  <span className="font-bold text-primary text-base tabular-nums">
                    {formatSar(o.totalHalalas)}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {o.city || ""} {o.addressLabel ? `· ${o.addressLabel}` : ""}
                </p>
              </Link>
            ))}
          </div>

          {/* Desktop 14px table */}
          <div className="hidden md:block overflow-x-auto rounded-2xl border border-border bg-card">
            <table className="w-full text-[14px]">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="text-start font-semibold p-3">رقم الطلب</th>
                  <th className="text-start font-semibold p-3">العميل</th>
                  <th className="text-start font-semibold p-3">المدينة / العنوان</th>
                  <th className="text-start font-semibold p-3">المنتجات</th>
                  <th className="text-start font-semibold p-3">الإجمالي</th>
                  <th className="text-start font-semibold p-3">الحالة</th>
                  <th className="text-start font-semibold p-3">التاريخ</th>
                </tr>
              </thead>
              <tbody>
                {items.map((o) => (
                  <tr key={o.id} className="border-t border-border hover:bg-muted/20">
                    <td className="p-3 font-bold">
                      <Link to={`/admin/orders/${o.id}`} className="text-primary hover:underline">
                        {o.code || o.id}
                      </Link>
                    </td>
                    <td className="p-3">
                      <p className="font-semibold">{o.customerName || "عميل"}</p>
                      {o.customerPhone && (
                        <p className="text-xs text-muted-foreground tabular-nums" dir="ltr">
                          {o.customerPhone}
                        </p>
                      )}
                    </td>
                    <td className="p-3 text-muted-foreground">
                      {o.city || "—"} {o.addressLabel ? `· ${o.addressLabel}` : ""}
                    </td>
                    <td className="p-3 tabular-nums">{o.items?.length || 0}</td>
                    <td className="p-3 font-bold text-primary tabular-nums">
                      {formatSar(o.totalHalalas)}
                    </td>
                    <td className="p-3">
                      <div className="flex flex-wrap items-center gap-1">
                        <StatusBadge status={o.status} />
                        {o.status === "returned" && (
                          <ReturnInspectionBadge inspectionStatus={o.returnInspectionStatus} />
                        )}
                      </div>
                    </td>
                    <td className="p-3 text-xs text-muted-foreground tabular-nums">
                      {o.created_date ? new Date(o.created_date).toLocaleDateString("ar-SA") : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <AdminPagination
            page={currentPage}
            totalPages={totalPages}
            total={total}
            onPageChange={(p) => updateSearch({ page: p })}
          />
        </>
      )}
    </div>
  );
}
