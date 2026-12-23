import { useMemo, useState } from "react";
import { Link, getRouteApi, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  Boxes,
  ArrowDownRight,
  ArrowUpRight,
  HandCoins,
  Plus,
  Pencil,
  Search,
  Layers,
} from "lucide-react";
import { toast } from "sonner";
import { adminAddInventoryBatch, adminUpdateProduct } from "@/lib/server-fns";
import { AdminPagination, PageHeader } from "@/components/admin/AdminUi";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose,
} from "@/components/ui/dialog";
import { formatSar } from "@/lib/money";
import { useAuth } from "@/lib/AuthContext";
import { hasPermission, PERMISSIONS } from "@/lib/rbac";
import { cn } from "@/lib/utils";

const routeApi = getRouteApi("/admin/inventory");

const TYPE_META = {
  order_deduct: { label: "خصم طلب", icon: ArrowDownRight, tone: "text-destructive bg-destructive/10" },
  order_restore: { label: "استرجاع إلغاء", icon: ArrowUpRight, tone: "text-action bg-action/10" },
  purchase_receive: { label: "استلام دفعة", icon: Plus, tone: "text-emerald-700 bg-emerald-500/15" },
  admin_adjust: { label: "تعديل يدوي", icon: HandCoins, tone: "text-primary bg-primary/10" },
};

function stockTone(stock) {
  if (!Number.isFinite(stock)) return { label: "—", cls: "bg-muted text-muted-foreground" };
  if (stock <= 0) return { label: "نفد المخزون", cls: "bg-destructive/10 text-destructive" };
  if (stock <= 10) return { label: "مخزون منخفض", cls: "bg-accent/15 text-accent-foreground" };
  return { label: "متوفر", cls: "bg-action/10 text-action" };
}

export function InventoryScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const canEdit = hasPermission(user, PERMISSIONS.PRODUCTS_EDIT);
  const { products = [], batches = [], movementsPage } = routeApi.useLoaderData();
  const { page: searchPage, type: typeFilter } = routeApi.useSearch();
  const navigate = routeApi.useNavigate();

  const updateProductFn = useServerFn(adminUpdateProduct);
  const addBatchFn = useServerFn(adminAddInventoryBatch);

  const [q, setQ] = useState("");
  const [stockFilter, setStockFilter] = useState("all");
  const [adjustTarget, setAdjustTarget] = useState(null);
  const [adjustStockVal, setAdjustStockVal] = useState("");
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchForm, setBatchForm] = useState({
    productId: products[0]?.id || "",
    quantity: "10",
    expiryDate: new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10),
    costSar: "10",
    reason: "",
  });
  const [saving, setSaving] = useState(false);

  const nameById = useMemo(() => Object.fromEntries(products.map((p) => [p.id, p.name])), [products]);
  const movements = movementsPage?.items || [];
  const totalMovePages = movementsPage?.totalPages || 1;
  const totalMoves = movementsPage?.total ?? movements.length;

  const filteredProducts = useMemo(() => {
    const t = q.trim().toLowerCase();
    return products.filter((p) => {
      if (t && !p.name.toLowerCase().includes(t)) return false;
      if (stockFilter === "out" && p.stock > 0) return false;
      if (stockFilter === "low" && !(p.stock > 0 && p.stock <= 10)) return false;
      if (stockFilter === "ok" && p.stock <= 10) return false;
      return true;
    });
  }, [products, q, stockFilter]);

  const handleSaveStockAdjust = async () => {
    if (!adjustTarget || !canEdit) return;
    const nextQty = Number(adjustStockVal);
    if (!Number.isFinite(nextQty) || nextQty < 0) {
      toast.error("أدخل كمية صحيحة أكبر من أو تساوي صفر");
      return;
    }
    setSaving(true);
    try {
      await updateProductFn({ data: { id: adjustTarget.id, stock: nextQty } });
      toast.success(`تم تحديث مخزون «${adjustTarget.name}»`);
      setAdjustTarget(null);
      router.invalidate();
    } catch (err) {
      toast.error(err?.message || "تعذر تحديث المخزون");
    } finally {
      setSaving(false);
    }
  };

  const handleCreateBatch = async (e) => {
    e.preventDefault();
    if (!canEdit) return;
    const qty = Number(batchForm.quantity);
    const costHalalas = Math.round(Number(batchForm.costSar || 0) * 100);
    if (!batchForm.productId || !Number.isFinite(qty) || qty <= 0) {
      toast.error("اختر المنتج وأدخل كمية صحيحة");
      return;
    }
    setSaving(true);
    try {
      await addBatchFn({
        data: {
          productId: batchForm.productId,
          quantity: qty,
          expiryDate: batchForm.expiryDate,
          costPriceHalalas: Math.max(0, costHalalas),
          reason: batchForm.reason || undefined,
        },
      });
      toast.success("تم تسجيل الدفعة الجديدة وتحديث المخزون");
      setBatchModalOpen(false);
      router.invalidate();
    } catch (err) {
      toast.error(err?.message || "تعذر إضافة الدفعة");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      <PageHeader
        breadcrumbs={[{ label: "لوحة التحكم", to: "/admin" }, { label: "المخزون" }]}
        title="المخزون والدفعات (FEFO)"
        subtitle="إدارة كميات المنتجات والدفعات وتاريخ الصلاحية وسجل الحركات"
        action={
          canEdit ? (
            <Button
              type="button"
              onClick={() => {
                setBatchForm((prev) => ({
                  ...prev,
                  productId: prev.productId || products[0]?.id || "",
                }));
                setBatchModalOpen(true);
              }}
              className="min-h-[44px] gap-1.5"
            >
              <Plus size={16} /> إضافة دفعة جديدة
            </Button>
          ) : null
        }
      />

      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Boxes size={18} className="text-primary" />
            <h2 className="font-bold text-base">المنتجات حسب المخزون</h2>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative">
              <Search className="absolute top-1/2 -translate-y-1/2 start-3 text-muted-foreground" size={15} />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="بحث بالمنتج..."
                className="ps-9 sm:w-52"
              />
            </div>
            <Select value={stockFilter} onValueChange={setStockFilter}>
              <SelectTrigger className="sm:w-40"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">كل الحالات</SelectItem>
                <SelectItem value="out">نفد المخزون</SelectItem>
                <SelectItem value="low">مخزون منخفض</SelectItem>
                <SelectItem value="ok">متوفر</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {filteredProducts.length === 0 ? (
          <div className="text-center text-sm text-muted-foreground py-12 border border-dashed border-border rounded-2xl">
            لا توجد منتجات مطابقة.
          </div>
        ) : (
          <>
            {/* Mobile cards */}
            <div className="grid grid-cols-1 gap-2.5 md:hidden">
              {filteredProducts.map((p) => {
                const t = stockTone(p.stock);
                return (
                  <div key={p.id} className="rounded-2xl border border-border bg-card p-4 flex items-center justify-between gap-3">
                    <div>
                      <p className="font-bold">{p.name}</p>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="text-xs text-muted-foreground">الكمية:</span>
                        <strong className="tabular-nums text-sm">{Number.isFinite(p.stock) ? p.stock : "—"}</strong>
                        <span className={cn("inline-block rounded-full px-2 py-0.5 text-xs font-semibold", t.cls)}>
                          {t.label}
                        </span>
                      </div>
                    </div>
                    {canEdit && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setAdjustTarget(p);
                          setAdjustStockVal(String(p.stock ?? 0));
                        }}
                        className="min-h-[40px] gap-1 shrink-0"
                      >
                        <Pencil size={14} /> تعديل
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Desktop 14px table */}
            <div className="hidden md:block overflow-x-auto rounded-2xl border border-border bg-card">
              <table className="w-full text-[14px]">
                <thead className="bg-muted/50 text-muted-foreground">
                  <tr>
                    <th className="text-start font-semibold p-3">المنتج</th>
                    <th className="text-start font-semibold p-3">المخزون الحالي</th>
                    <th className="text-start font-semibold p-3">أقرب انتهاء صلاحية</th>
                    <th className="text-start font-semibold p-3">الحالة</th>
                    {canEdit && <th className="text-start font-semibold p-3">إجراء</th>}
                  </tr>
                </thead>
                <tbody>
                  {filteredProducts.map((p) => {
                    const t = stockTone(p.stock);
                    return (
                      <tr key={p.id} className="border-t border-border">
                        <td className="p-3 font-semibold">{p.name}</td>
                        <td className="p-3 tabular-nums">
                          <span className={cn(p.stock <= 0 ? "text-destructive font-bold" : p.stock <= 10 ? "text-accent font-bold" : "")}>
                            {Number.isFinite(p.stock) ? p.stock : "—"}
                          </span>
                        </td>
                        <td className="p-3 text-muted-foreground tabular-nums">{p.expiryDate || "—"}</td>
                        <td className="p-3">
                          <span className={cn("inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold", t.cls)}>{t.label}</span>
                        </td>
                        {canEdit && (
                          <td className="p-3">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setAdjustTarget(p);
                                setAdjustStockVal(String(p.stock ?? 0));
                              }}
                              className="gap-1 min-h-[36px]"
                            >
                              <Pencil size={13} /> تعديل الكمية
                            </Button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {batches.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Layers size={18} className="text-primary" />
            <h2 className="font-bold text-base">دفعات المخزون (FEFO)</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {batches.slice(0, 9).map((b) => (
              <div key={b.id} className="rounded-2xl border border-border bg-card p-3.5 text-sm space-y-1">
                <p className="font-bold">{nameById[b.productId] || "منتج"}</p>
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>الكمية: <strong className="text-foreground tabular-nums">{b.quantity}</strong></span>
                  <span>التكلفة: <strong className="text-foreground tabular-nums">{formatSar(b.costPriceHalalas || 0)}</strong></span>
                </div>
                <p className="text-xs text-muted-foreground tabular-nums">تاريخ الانتهاء: {b.expiryDate}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-base">سجل حركات المخزون ({totalMoves})</h2>
          <Select
            value={typeFilter || "all"}
            onValueChange={(val) =>
              navigate({ search: () => ({ page: 1, type: val }) })
            }
          >
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">كل الحركات</SelectItem>
              <SelectItem value="purchase_receive">استلام دفعات</SelectItem>
              <SelectItem value="admin_adjust">تعديل يدوي</SelectItem>
              <SelectItem value="order_deduct">خصم طلبات</SelectItem>
              <SelectItem value="order_restore">استرجاع إلغاء</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {movements.length === 0 ? (
          <div className="text-center text-sm text-muted-foreground py-12 border border-dashed border-border rounded-2xl">
            لا توجد حركات مخزون مطابقة.
          </div>
        ) : (
          <>
            <div className="space-y-2">
              {movements.map((m) => {
                const meta = TYPE_META[m.type] || TYPE_META.admin_adjust;
                const Icon = meta.icon;
                const time = m.created_date
                  ? new Date(m.created_date).toLocaleString("ar-SA", { dateStyle: "short", timeStyle: "short" })
                  : "";
                return (
                  <div key={m.id} className="rounded-xl border border-border bg-card p-3 flex items-start gap-3">
                    <span className={cn("w-9 h-9 rounded-full grid place-items-center shrink-0", meta.tone)}>
                      <Icon size={16} />
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-sm">{nameById[m.productId] || m.productId}</span>
                        <span className={cn("inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold", meta.tone)}>
                          {meta.label}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        التغيير:{" "}
                        <span className={cn("font-bold tabular-nums", m.quantityChange < 0 ? "text-destructive" : "text-action")}>
                          {m.quantityChange > 0 ? "+" : ""}{m.quantityChange}
                        </span>
                        {Number.isFinite(m.stockBefore) && Number.isFinite(m.stockAfter) && (
                          <span className="mx-1 tabular-nums">({m.stockBefore} ← {m.stockAfter})</span>
                        )}
                        {m.reason && <span className="mx-1">· {m.reason}</span>}
                      </p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        {time}
                        {m.orderId && (
                          <>
                            {" · "}
                            <Link to={`/admin/orders/${m.orderId}`} className="text-primary hover:underline">الطلب</Link>
                          </>
                        )}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
            <AdminPagination
              page={searchPage || 1}
              totalPages={totalMovePages}
              total={totalMoves}
              onPageChange={(nextPage) =>
                navigate({ search: (prev) => ({ ...prev, page: nextPage }) })
              }
            />
          </>
        )}
      </section>

      {/* Adjust stock dialog */}
      <Dialog open={!!adjustTarget} onOpenChange={(o) => !o && setAdjustTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>تعديل مخزون: {adjustTarget?.name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>الكمية الجديدة ({adjustTarget?.unitLabel})</Label>
              <Input
                type="number"
                step="0.5"
                min="0"
                value={adjustStockVal}
                onChange={(e) => setAdjustStockVal(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <DialogClose asChild><Button variant="outline">إلغاء</Button></DialogClose>
            <Button onClick={handleSaveStockAdjust} disabled={saving}>حفظ التعديل</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add inventory batch dialog */}
      <Dialog open={batchModalOpen} onOpenChange={setBatchModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>إضافة دفعة مخزون جديدة</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateBatch} className="space-y-3">
            <div className="space-y-1">
              <Label>المنتج</Label>
              <Select
                value={batchForm.productId}
                onValueChange={(v) => setBatchForm({ ...batchForm, productId: v })}
              >
                <SelectTrigger><SelectValue placeholder="اختر المنتج" /></SelectTrigger>
                <SelectContent>
                  {products.map((p) => (
                    <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>الكمية المستلمة</Label>
                <Input
                  type="number"
                  step="0.5"
                  min="0.5"
                  required
                  value={batchForm.quantity}
                  onChange={(e) => setBatchForm({ ...batchForm, quantity: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>تكلفة الوحدة (ريال)</Label>
                <Input
                  type="number"
                  step="0.25"
                  min="0"
                  required
                  value={batchForm.costSar}
                  onChange={(e) => setBatchForm({ ...batchForm, costSar: e.target.value })}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>تاريخ انتهاء الصلاحية</Label>
              <Input
                type="date"
                required
                value={batchForm.expiryDate}
                onChange={(e) => setBatchForm({ ...batchForm, expiryDate: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>ملاحظة / المورد</Label>
              <Input
                value={batchForm.reason}
                onChange={(e) => setBatchForm({ ...batchForm, reason: e.target.value })}
                placeholder="مثال: توريد مزارع القصيم"
              />
            </div>
            <DialogFooter>
              <DialogClose asChild><Button type="button" variant="outline">إلغاء</Button></DialogClose>
              <Button type="submit" disabled={saving}>إضافة الدفعة</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
