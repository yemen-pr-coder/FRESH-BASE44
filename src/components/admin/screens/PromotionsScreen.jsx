import { useMemo, useRef, useState } from "react";
import { getRouteApi, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Plus, Pencil, Trash2, Megaphone, Search, Upload, Loader2, Tag } from "lucide-react";
import { toast } from "sonner";
import {
  adminCreatePromotion, adminUpdatePromotion, adminDeletePromotion,
} from "@/lib/server-fns";
import { AdminPagination, PageHeader } from "@/components/admin/AdminUi";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogTrigger, AlertDialogContent, AlertDialogHeader, AlertDialogTitle,
  AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction,
} from "@/components/ui/alert-dialog";
import { validatePromotion } from "@/lib/adminValidation";
import { resolveMediaUrl } from "@/lib/mediaUrl";
import { useAuth } from "@/lib/AuthContext";
import { hasPermission, PERMISSIONS } from "@/lib/rbac";

const routeApi = getRouteApi("/admin/promotions");
const PAGE_SIZE = 10;

function emptyForm() {
  return {
    title: "",
    subtitle: "",
    badge: "عرض",
    image: "",
    discountPercent: "",
    startDate: "",
    endDate: "",
    active: true,
    productIds: [],
  };
}

export function PromotionsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const canEdit = hasPermission(user, PERMISSIONS.PRODUCTS_EDIT);
  const canDelete = hasPermission(user, PERMISSIONS.PRODUCTS_DELETE);
  const { promotions, products = [] } = routeApi.useLoaderData();
  const createFn = useServerFn(adminCreatePromotion);
  const updateFn = useServerFn(adminUpdatePromotion);
  const deleteFn = useServerFn(adminDeletePromotion);

  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(null);
  const [productQuery, setProductQuery] = useState("");
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);
  const fileRef = useRef(null);

  const productNameById = useMemo(
    () => Object.fromEntries(products.map((p) => [p.id, p.name])),
    [products],
  );

  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    return promotions.filter((p) => {
      if (t && !(`${p.title || ""} ${p.subtitle || ""} ${p.badge || ""}`.toLowerCase().includes(t))) {
        return false;
      }
      if (statusFilter === "active" && !p.active) return false;
      if (statusFilter === "inactive" && p.active) return false;
      return true;
    });
  }, [promotions, q, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = useMemo(
    () => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filtered, safePage],
  );

  const filteredModalProducts = useMemo(() => {
    const t = productQuery.trim().toLowerCase();
    if (!t) return products;
    return products.filter((p) => p.name.toLowerCase().includes(t));
  }, [products, productQuery]);

  const openNew = () => {
    if (!canEdit) return;
    setErrors({});
    setProductQuery("");
    setEditing(emptyForm());
  };

  const openEdit = (p) => {
    if (!canEdit) return;
    setErrors({});
    setProductQuery("");
    setEditing({
      ...p,
      discountPercent: p.discountPercent ?? "",
      productIds: Array.isArray(p.productIds) ? p.productIds : [],
    });
  };

  const toggleProductLink = (productId) => {
    setEditing((prev) => {
      if (!prev) return prev;
      const current = Array.isArray(prev.productIds) ? prev.productIds : [];
      const exists = current.includes(productId);
      return {
        ...prev,
        productIds: exists ? current.filter((id) => id !== productId) : [...current, productId],
      };
    });
  };

  const handlePromoImageUpload = async (file) => {
    if (!file) return;
    setUploadingImg(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/admin/upload-image", {
        method: "POST",
        body: fd,
        credentials: "include",
        headers: { "X-Requested-With": "XMLHttpRequest" },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !(json?.path || json?.publicUrl)) {
        throw new Error(json?.error || "فشل رفع صورة العرض");
      }
      setEditing((prev) => (prev ? { ...prev, image: json.path || json.publicUrl } : prev));
      toast.success("تم رفع صورة العرض بنجاح");
    } catch (err) {
      toast.error(err?.message || "تعذر رفع الصورة");
    } finally {
      setUploadingImg(false);
    }
  };

  const save = async () => {
    if (!canEdit || !editing) return;
    const payload = {
      ...editing,
      discountPercent: editing.discountPercent === "" ? undefined : Number(editing.discountPercent),
      productIds: Array.isArray(editing.productIds) ? editing.productIds : [],
    };
    const { errors: errs, valid } = validatePromotion(payload);
    setErrors(errs);
    if (!valid) {
      toast.error("راجع الحقول");
      return;
    }
    setSaving(true);
    try {
      if (editing.id) {
        const { id, ...patch } = payload;
        await updateFn({ data: { id, ...patch } });
        toast.success("تم تحديث العرض");
      } else {
        await createFn({ data: payload });
        toast.success("تم إنشاء العرض");
      }
      setEditing(null);
      router.invalidate();
    } catch (err) {
      toast.error(err?.message || "تعذر الحفظ");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id) => {
    if (!canDelete) return;
    try {
      await deleteFn({ data: { id } });
      toast.success("تم حذف العرض");
      router.invalidate();
    } catch {
      toast.error("تعذر الحذف");
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        breadcrumbs={[{ label: "لوحة التحكم", to: "/admin" }, { label: "العروض" }]}
        title="العروض الترويجية"
        subtitle={`${promotions.length} عرض`}
        action={
          canEdit ? (
            <Button onClick={openNew} className="min-h-[44px] gap-1.5">
              <Plus size={16} /> عرض جديد
            </Button>
          ) : null
        }
      />

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="absolute top-1/2 -translate-y-1/2 start-3 text-muted-foreground" size={16} />
          <Input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder="ابحث بالعنوان أو الوصف..."
            className="ps-9"
          />
        </div>
        <Select
          value={statusFilter}
          onValueChange={(v) => {
            setStatusFilter(v);
            setPage(1);
          }}
        >
          <SelectTrigger className="sm:w-44"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل الحالات</SelectItem>
            <SelectItem value="active">نشطة</SelectItem>
            <SelectItem value="inactive">متوقفة</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-16 border border-dashed border-border rounded-2xl space-y-2">
          <Megaphone className="mx-auto text-muted-foreground" size={32} />
          <p className="text-sm text-muted-foreground">لا توجد عروض. أنشئ عرضاً ليظهر في المتجر.</p>
        </div>
      ) : (
        <>
          <div className="space-y-3">
            {paged.map((p) => {
              const linkedCount = Array.isArray(p.productIds) ? p.productIds.length : 0;
              return (
                <div key={p.id} className="rounded-2xl border border-border bg-card p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                  {p.image ? (
                    <img
                      src={resolveMediaUrl(p.image)}
                      alt={p.title}
                      loading="lazy"
                      className="w-full sm:w-20 h-32 sm:h-16 rounded-xl object-cover bg-muted shrink-0"
                    />
                  ) : null}
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-base">{p.title}</span>
                      {p.badge ? (
                        <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-semibold text-secondary-foreground">
                          {p.badge}
                        </span>
                      ) : null}
                      {p.discountPercent ? (
                        <span className="text-xs font-bold text-accent">خصم {p.discountPercent}٪</span>
                      ) : null}
                    </div>
                    {p.subtitle && <p className="text-sm text-muted-foreground mt-0.5">{p.subtitle}</p>}
                    <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground mt-1">
                      <span dir="ltr">{p.startDate || "—"} ← {p.endDate || "—"}</span>
                      {linkedCount > 0 && (
                        <span className="inline-flex items-center gap-1 text-primary font-semibold">
                          <Tag size={12} /> مرتبط بـ {linkedCount} منتج (
                          {p.productIds.slice(0, 2).map((id) => productNameById[id]).filter(Boolean).join("، ")}
                          {linkedCount > 2 ? "..." : ""})
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 self-end sm:self-center">
                    {canEdit && (
                      <>
                        <Switch
                          checked={p.active}
                          onCheckedChange={async (v) => {
                            await updateFn({ data: { id: p.id, active: v } });
                            router.invalidate();
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          aria-label="تعديل"
                          className="p-2 min-h-[44px] min-w-[44px] grid place-items-center hover:bg-muted rounded-lg"
                        >
                          <Pencil size={16} />
                        </button>
                      </>
                    )}
                    {canDelete && (
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <button
                            type="button"
                            aria-label="حذف"
                            className="p-2 min-h-[44px] min-w-[44px] grid place-items-center hover:bg-destructive/10 rounded-lg"
                          >
                            <Trash2 size={16} className="text-destructive" />
                          </button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>حذف العرض</AlertDialogTitle>
                            <AlertDialogDescription>سيتم حذف "{p.title}" نهائياً.</AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>إلغاء</AlertDialogCancel>
                            <AlertDialogAction onClick={() => remove(p.id)}>تأكيد الحذف</AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <AdminPagination page={safePage} totalPages={totalPages} total={filtered.length} onPageChange={setPage} />
        </>
      )}

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing?.id ? "تعديل العرض" : "عرض جديد"}</DialogTitle>
          </DialogHeader>
          {editing && (
            <div className="space-y-3">
              <div className="space-y-1">
                <Label>العنوان *</Label>
                <Input value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
                {errors.title && <p className="text-xs text-destructive">{errors.title}</p>}
              </div>
              <div className="space-y-1">
                <Label>العنوان الفرعي</Label>
                <Input value={editing.subtitle} onChange={(e) => setEditing({ ...editing, subtitle: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>الشارة</Label>
                  <Input value={editing.badge} onChange={(e) => setEditing({ ...editing, badge: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label>نسبة الخصم ٪</Label>
                  <Input type="number" value={editing.discountPercent} onChange={(e) => setEditing({ ...editing, discountPercent: e.target.value })} />
                  {errors.discountPercent && <p className="text-xs text-destructive">{errors.discountPercent}</p>}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>تاريخ البداية</Label>
                  <Input type="date" value={editing.startDate} onChange={(e) => setEditing({ ...editing, startDate: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label>تاريخ النهاية</Label>
                  <Input type="date" value={editing.endDate} onChange={(e) => setEditing({ ...editing, endDate: e.target.value })} />
                  {errors.endDate && <p className="text-xs text-destructive">{errors.endDate}</p>}
                </div>
              </div>
              <div className="space-y-1">
                <Label>صورة العرض</Label>
                <div className="flex gap-2">
                  <Input
                    value={editing.image}
                    onChange={(e) => setEditing({ ...editing, image: e.target.value })}
                    dir="ltr"
                    placeholder="https://... أو مسار الصورة"
                  />
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/avif"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handlePromoImageUpload(f);
                      e.target.value = "";
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={uploadingImg}
                    onClick={() => fileRef.current?.click()}
                    className="shrink-0 gap-1"
                  >
                    {uploadingImg ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
                    رفع
                  </Button>
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-border p-3">
                <div className="flex items-center justify-between gap-2">
                  <Label className="text-xs font-bold">ربط العرض بالمنتجات ({editing.productIds?.length || 0})</Label>
                  <Input
                    value={productQuery}
                    onChange={(e) => setProductQuery(e.target.value)}
                    placeholder="بحث عن منتج..."
                    className="h-8 max-w-[170px] text-xs"
                  />
                </div>
                <div className="max-h-36 overflow-y-auto space-y-1 pe-1">
                  {filteredModalProducts.length === 0 ? (
                    <p className="text-xs text-muted-foreground py-2 text-center">لا توجد منتجات</p>
                  ) : (
                    filteredModalProducts.map((prod) => {
                      const checked = (editing.productIds || []).includes(prod.id);
                      return (
                        <label
                          key={prod.id}
                          className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-muted cursor-pointer"
                        >
                          <span className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleProductLink(prod.id)}
                              className="accent-primary"
                            />
                            <span className="font-medium">{prod.name}</span>
                          </span>
                          <span className="text-muted-foreground">{prod.unitLabel}</span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Switch checked={editing.active} onCheckedChange={(v) => setEditing({ ...editing, active: v })} id="pactive" />
                <Label htmlFor="pactive">نشط</Label>
              </div>
            </div>
          )}
          <DialogFooter>
            <DialogClose asChild><Button variant="outline">إلغاء</Button></DialogClose>
            <Button onClick={save} disabled={saving}>حفظ</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
