import { useMemo, useState } from "react";
import { Link, getRouteApi, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Plus, Search, Pencil, Trash2, Power } from "lucide-react";
import { toast } from "sonner";
import { adminUpdateProduct, adminDeleteProduct } from "@/lib/server-fns";
import { ProductImage } from "@/components/fresh/ProductImage";
import { PageHeader } from "@/components/admin/AdminUi";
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

  const catName = (slug) => categories.find((c) => c.slug === slug)?.name || slug;

  const filtered = useMemo(() => {
    const t = q.trim();
    return products.filter((p) => {
      if (t && !(p.name.includes(t) || (p.nameEn || "").toLowerCase().includes(t.toLowerCase()))) return false;
      if (cat !== "all" && p.categoryId !== cat) return false;
      if (status === "active" && !p.active) return false;
      if (status === "inactive" && p.active) return false;
      if (status === "out" && p.stock > 0) return false;
      return true;
    });
  }, [products, q, cat, status]);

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
    } catch {
      toast.error("تعذر الحذف");
    }
  };

  return (
    <div>
      <PageHeader
        title="المنتجات"
        subtitle={`${products.length} منتج إجمالاً`}
        action={
          canCreate ? (
            <Button asChild className="min-h-[44px]">
              <Link to="/admin/products/new"><Plus size={16} /> منتج جديد</Link>
            </Button>
          ) : null
        }
      />

      <div className="flex flex-col sm:flex-row gap-2 mb-4">
        <div className="relative flex-1">
          <Search className="absolute top-1/2 -translate-y-1/2 start-3 text-muted-foreground" size={16} />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث بالاسم..." className="ps-9" />
        </div>
        <Select value={cat} onValueChange={setCat}>
          <SelectTrigger className="sm:w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل الفئات</SelectItem>
            {categories.map((c) => (
              <SelectItem key={c.id} value={c.slug}>{c.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="sm:w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل الحالات</SelectItem>
            <SelectItem value="active">نشط</SelectItem>
            <SelectItem value="inactive">غير نشط</SelectItem>
            <SelectItem value="out">نفد المخزون</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {filtered.length === 0 ? (
        <div className="text-center text-sm text-muted-foreground py-16 border border-dashed border-border rounded-2xl">
          لا توجد منتجات مطابقة.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-muted-foreground">
              <tr>
                <th className="text-start font-semibold p-3">المنتج</th>
                <th className="text-start font-semibold p-3 hidden sm:table-cell">الفئة</th>
                <th className="text-start font-semibold p-3">السعر</th>
                <th className="text-start font-semibold p-3">المخزون</th>
                <th className="text-start font-semibold p-3">الحالة</th>
                <th className="text-start font-semibold p-3">إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => (
                <tr key={p.id} className="border-t border-border">
                  <td className="p-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-lg overflow-hidden bg-muted shrink-0">
                        <ProductImage product={p} className="w-full h-full" alt={p.name} />
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold line-clamp-1">{p.name}</p>
                        <p className="text-xs text-muted-foreground">{p.unitLabel}</p>
                      </div>
                    </div>
                  </td>
                  <td className="p-3 hidden sm:table-cell">{catName(p.categoryId)}</td>
                  <td className="p-3 font-semibold">{formatSar(p.priceHalalas)}</td>
                  <td className="p-3">
                    <span className={cn(p.stock <= 0 ? "text-destructive font-bold" : p.stock <= 10 ? "text-accent font-bold" : "")}>
                      {p.stock}
                    </span>
                  </td>
                  <td className="p-3">
                    <span className={cn("inline-block rounded-full px-2 py-0.5 text-xs font-semibold", p.active ? "bg-action/10 text-action" : "bg-muted text-muted-foreground")}>
                      {p.active ? "نشط" : "مخفي"}
                    </span>
                  </td>
                  <td className="p-3">
                    <div className="flex items-center gap-1">
                      {canEdit && (
                        <>
                          <Link to={`/admin/products/${p.id}`} aria-label="تعديل" className="p-2 min-h-[44px] min-w-[44px] grid place-items-center hover:bg-muted rounded-lg">
                            <Pencil size={16} />
                          </Link>
                          <button type="button" onClick={() => toggleActive(p)} aria-label="تفعيل/إخفاء" className="p-2 min-h-[44px] min-w-[44px] grid place-items-center hover:bg-muted rounded-lg">
                            <Power size={16} className={p.active ? "text-action" : "text-muted-foreground"} />
                          </button>
                        </>
                      )}
                      {canDelete && (
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <button type="button" aria-label="حذف" className="p-2 min-h-[44px] min-w-[44px] grid place-items-center hover:bg-destructive/10 rounded-lg">
                              <Trash2 size={16} className="text-destructive" />
                            </button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>حذف المنتج</AlertDialogTitle>
                              <AlertDialogDescription>
                                سيتم حذف "{p.name}" نهائياً. لا يمكن التراجع عن هذا الإجراء.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>إلغاء</AlertDialogCancel>
                              <AlertDialogAction onClick={() => remove(p.id)}>تأكيد الحذف</AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
