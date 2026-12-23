import { useMemo, useState } from "react";
import { Link, getRouteApi, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Plus, Search, Pencil, Trash2, Power, Package } from "lucide-react";
import { toast } from "sonner";
import { adminUpdateProduct, adminDeleteProduct } from "@/lib/server-fns";
import { ProductImage } from "@/components/fresh/ProductImage";
import { AdminPagination, PageHeader } from "@/components/admin/AdminUi";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog, AlertDialogTrigger, AlertDialogContent, AlertDialogHeader, AlertDialogTitle,
  AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction,
} from "@/components/ui/alert-dialog";
import { formatSar } from "@/lib/money";
import { useAuth } from "@/lib/AuthContext";
import { hasPermission, PERMISSIONS } from "@/lib/rbac";
import { cn } from "@/lib/utils";

const routeApi = getRouteApi("/admin/products/");
const PAGE_SIZE = 12;

export function ProductsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const canCreate = hasPermission(user, PERMISSIONS.PRODUCTS_CREATE);
  const canEdit = hasPermission(user, PERMISSIONS.PRODUCTS_EDIT);
  const canDelete = hasPermission(user, PERMISSIONS.PRODUCTS_DELETE);
  const { products, categories } = routeApi.useLoaderData();
  const updateFn = useServerFn(adminUpdateProduct);
  const deleteFn = useServerFn(adminDeleteProduct);

  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const [status, setStatus] = useState("all");
  const [sortBy, setSortBy] = useState("default");
  const [page, setPage] = useState(1);

  const catName = (slug) => categories.find((c) => c.slug === slug)?.name || slug;

  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    const list = products.filter((p) => {
      if (t && !(p.name.toLowerCase().includes(t) || (p.nameEn || "").toLowerCase().includes(t))) return false;
      if (cat !== "all" && p.categoryId !== cat) return false;
      if (status === "active" && !p.active) return false;
      if (status === "inactive" && p.active) return false;
      if (status === "out" && p.stock > 0) return false;
      if (status === "low" && !(p.stock > 0 && p.stock <= 10)) return false;
      return true;
    });

    if (sortBy === "price_asc") return [...list].sort((a, b) => a.priceHalalas - b.priceHalalas);
    if (sortBy === "price_desc") return [...list].sort((a, b) => b.priceHalalas - a.priceHalalas);
    if (sortBy === "stock_asc") return [...list].sort((a, b) => a.stock - b.stock);
    if (sortBy === "name") return [...list].sort((a, b) => a.name.localeCompare(b.name, "ar"));
    return list;
  }, [products, q, cat, status, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedItems = useMemo(
    () => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filtered, safePage],
  );

  const toggleActive = async (p) => {
    try {
      await updateFn({ data: { id: p.id, active: !p.active } });
      toast.success(p.active ? "تم إخفاء المنتج" : "تم تفعيل المنتج");
      router.invalidate();
    } catch {
      toast.error("تعذر التحديث");
    }
  };

  const remove = async (id) => {
    try {
      await deleteFn({ data: { id } });
      toast.success("تم حذف المنتج");
      router.invalidate();
    } catch (err) {
      toast.error(err?.message || "تعذر الحذف");
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        breadcrumbs={[{ label: "لوحة التحكم", to: "/admin" }, { label: "المنتجات" }]}
        title="المنتجات"
        subtitle={`${products.length} منتج إجمالاً`}
        action={
          canCreate ? (
            <Button asChild className="min-h-[44px] gap-1.5">
              <Link to="/admin/products/new">
                <Plus size={16} /> منتج جديد
              </Link>
            </Button>
          ) : null
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
        <div className="relative">
          <Search className="absolute top-1/2 -translate-y-1/2 start-3 text-muted-foreground" size={16} />
          <Input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder="ابحث بالاسم..."
            className="ps-9"
          />
        </div>
        <Select
          value={cat}
          onValueChange={(v) => {
            setCat(v);
            setPage(1);
          }}
        >
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل الفئات</SelectItem>
            {categories.map((c) => (
              <SelectItem key={c.id} value={c.slug}>{c.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={status}
          onValueChange={(v) => {
            setStatus(v);
            setPage(1);
          }}
        >
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل الحالات</SelectItem>
            <SelectItem value="active">نشط</SelectItem>
            <SelectItem value="inactive">غير نشط</SelectItem>
            <SelectItem value="low">مخزون منخفض</SelectItem>
            <SelectItem value="out">نفد المخزون</SelectItem>
          </SelectContent>
        </Select>
        <Select value={sortBy} onValueChange={setSortBy}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="default">الترتيب الافتراضي</SelectItem>
            <SelectItem value="name">الاسم (أ-ي)</SelectItem>
            <SelectItem value="price_asc">السعر: الأقل أولاً</SelectItem>
            <SelectItem value="price_desc">السعر: الأعلى أولاً</SelectItem>
            <SelectItem value="stock_asc">المخزون: الأقل أولاً</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {filtered.length === 0 ? (
        <div className="text-center text-sm text-muted-foreground py-16 border border-dashed border-border rounded-2xl space-y-2">
          <Package className="mx-auto text-muted-foreground" size={32} />
          <p>لا توجد منتجات مطابقة لمعايير البحث.</p>
        </div>
      ) : (
        <>
          {/* Mobile cards view */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {pagedItems.map((p) => (
              <div key={p.id} className="rounded-2xl border border-border bg-card p-4 space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-14 h-14 rounded-xl overflow-hidden bg-muted shrink-0">
                    <ProductImage product={p} className="w-full h-full" alt={p.name} loading="lazy" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-bold text-base truncate">{p.name}</p>
                      <span
                        className={cn(
                          "shrink-0 inline-block rounded-full px-2 py-0.5 text-xs font-semibold",
                          p.active ? "bg-action/10 text-action" : "bg-muted text-muted-foreground",
                        )}
                      >
                        {p.active ? "نشط" : "مخفي"}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {catName(p.categoryId)} · {p.unitLabel}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between text-sm border-t border-border pt-2.5">
                  <div>
                    <span className="text-xs text-muted-foreground">السعر: </span>
                    <strong className="text-primary tabular-nums">{formatSar(p.priceHalalas)}</strong>
                  </div>
                  <div>
                    <span className="text-xs text-muted-foreground">المخزون: </span>
                    <strong
                      className={cn(
                        "tabular-nums",
                        p.stock <= 0 ? "text-destructive" : p.stock <= 10 ? "text-accent" : "text-foreground",
                      )}
                    >
                      {p.stock}
                    </strong>
                  </div>
                </div>

                {(canEdit || canDelete) && (
                  <div className="flex items-center justify-end gap-2 pt-1">
                    {canEdit && (
                      <>
                        <Button asChild variant="outline" size="sm" className="min-h-[40px] gap-1">
                          <Link to={`/admin/products/${p.id}`}>
                            <Pencil size={14} /> تعديل
                          </Link>
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => toggleActive(p)}
                          className="min-h-[40px] gap-1"
                        >
                          <Power size={14} /> {p.active ? "إخفاء" : "تفعيل"}
                        </Button>
                      </>
                    )}
                    {canDelete && (
                      <DeleteProductDialog product={p} onConfirm={() => remove(p.id)} />
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Desktop table view (14px font) */}
          <div className="hidden md:block overflow-x-auto rounded-2xl border border-border bg-card">
            <table className="w-full text-[14px]">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="text-start font-semibold p-3">المنتج</th>
                  <th className="text-start font-semibold p-3">الفئة</th>
                  <th className="text-start font-semibold p-3">السعر</th>
                  <th className="text-start font-semibold p-3">المخزون</th>
                  <th className="text-start font-semibold p-3">الحالة</th>
                  <th className="text-start font-semibold p-3">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {pagedItems.map((p) => (
                  <tr key={p.id} className="border-t border-border hover:bg-muted/20">
                    <td className="p-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg overflow-hidden bg-muted shrink-0">
                          <ProductImage product={p} className="w-full h-full" alt={p.name} loading="lazy" />
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold line-clamp-1">{p.name}</p>
                          <p className="text-xs text-muted-foreground">{p.unitLabel}</p>
                        </div>
                      </div>
                    </td>
                    <td className="p-3">{catName(p.categoryId)}</td>
                    <td className="p-3 font-semibold tabular-nums">{formatSar(p.priceHalalas)}</td>
                    <td className="p-3 tabular-nums">
                      <span className={cn(p.stock <= 0 ? "text-destructive font-bold" : p.stock <= 10 ? "text-accent font-bold" : "")}>
                        {p.stock}
                      </span>
                    </td>
                    <td className="p-3">
                      <span className={cn("inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold", p.active ? "bg-action/10 text-action" : "bg-muted text-muted-foreground")}>
                        {p.active ? "نشط" : "مخفي"}
                      </span>
                    </td>
                    <td className="p-3">
                      <div className="flex items-center gap-1">
                        {canEdit && (
                          <>
                            <Link to={`/admin/products/${p.id}`} aria-label="تعديل" className="p-2 min-h-[40px] min-w-[40px] grid place-items-center hover:bg-muted rounded-lg">
                              <Pencil size={16} />
                            </Link>
                            <button type="button" onClick={() => toggleActive(p)} aria-label="تفعيل/إخفاء" className="p-2 min-h-[40px] min-w-[40px] grid place-items-center hover:bg-muted rounded-lg">
                              <Power size={16} className={p.active ? "text-action" : "text-muted-foreground"} />
                            </button>
                          </>
                        )}
                        {canDelete && (
                          <DeleteProductDialog product={p} onConfirm={() => remove(p.id)} iconOnly />
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <AdminPagination
            page={safePage}
            totalPages={totalPages}
            total={filtered.length}
            onPageChange={setPage}
          />
        </>
      )}
    </div>
  );
}

function DeleteProductDialog({ product, onConfirm, iconOnly = false }) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        {iconOnly ? (
          <button
            type="button"
            aria-label="حذف"
            className="p-2 min-h-[40px] min-w-[40px] grid place-items-center hover:bg-destructive/10 rounded-lg"
          >
            <Trash2 size={16} className="text-destructive" />
          </button>
        ) : (
          <Button type="button" variant="outline" size="sm" className="min-h-[40px] text-destructive gap-1">
            <Trash2 size={14} /> حذف
          </Button>
        )}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>حذف المنتج</AlertDialogTitle>
          <AlertDialogDescription>
            سيتم حذف "{product.name}" نهائياً. لا يمكن التراجع عن هذا الإجراء.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>إلغاء</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>تأكيد الحذف</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
