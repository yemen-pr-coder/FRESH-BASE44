import { useState } from "react";
import { getRouteApi, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Plus, Pencil, Trash2, Megaphone } from "lucide-react";
import { toast } from "sonner";
import {
  adminCreatePromotion, adminUpdatePromotion, adminDeletePromotion,
} from "@/lib/server-fns";
import { PageHeader } from "@/components/admin/AdminUi";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogTrigger, AlertDialogContent, AlertDialogHeader, AlertDialogTitle,
  AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction,
} from "@/components/ui/alert-dialog";
import { validatePromotion } from "@/lib/adminValidation";
import { useAuth } from "@/lib/AuthContext";
import { hasPermission, PERMISSIONS } from "@/lib/rbac";

const routeApi = getRouteApi("/admin/promotions");

function emptyForm() {
  return { title: "", subtitle: "", badge: "عرض", image: "", discountPercent: "", startDate: "", endDate: "", active: true };
}

export function PromotionsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const canEdit = hasPermission(user, PERMISSIONS.PRODUCTS_EDIT);
  const canDelete = hasPermission(user, PERMISSIONS.PRODUCTS_DELETE);
  const { promotions } = routeApi.useLoaderData();
  const createFn = useServerFn(adminCreatePromotion);
  const updateFn = useServerFn(adminUpdatePromotion);
  const deleteFn = useServerFn(adminDeletePromotion);

  const [editing, setEditing] = useState(null);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const openNew = () => canEdit && setEditing(emptyForm());
  const openEdit = (p) => canEdit && setEditing({ ...p, discountPercent: p.discountPercent ?? "" });

  const save = async () => {
    if (!canEdit) return;
    const payload = {
      ...editing,
      discountPercent: editing.discountPercent === "" ? undefined : Number(editing.discountPercent),
    };
    const { errors: errs, valid } = validatePromotion(payload);
    setErrors(errs);
    if (!valid) { toast.error("راجع الحقول"); return; }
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
    <div>
      <PageHeader
        title="العروض الترويجية"
        subtitle={`${promotions.length} عرض`}
        action={canEdit ? <Button onClick={openNew} className="min-h-[44px]"><Plus size={16} /> عرض جديد</Button> : null}
      />

      {promotions.length === 0 ? (
        <div className="text-center py-16 border border-dashed border-border rounded-2xl">
          <Megaphone className="mx-auto text-muted-foreground mb-2" size={32} />
          <p className="text-sm text-muted-foreground">لا توجد عروض. أنشئ عرضاً ليظهر في المتجر.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {promotions.map((p) => (
            <div key={p.id} className="rounded-2xl border border-border bg-card p-4 flex items-center gap-3">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-bold">{p.title}</span>
                  {p.discountPercent ? <span className="text-xs font-bold text-accent">خصم {p.discountPercent}٪</span> : null}
                </div>
                <p className="text-xs text-muted-foreground">{p.subtitle}</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {p.startDate || "—"} ← {p.endDate || "—"}
                </p>
              </div>
              {canEdit && (
                <>
                  <Switch checked={p.active} onCheckedChange={async (v) => { await updateFn({ data: { id: p.id, active: v } }); router.invalidate(); }} />
                  <button type="button" onClick={() => openEdit(p)} aria-label="تعديل" className="p-2 min-h-[44px] min-w-[44px] grid place-items-center hover:bg-muted rounded-lg">
                    <Pencil size={16} />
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
          ))}
        </div>
      )}

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editing?.id ? "تعديل العرض" : "عرض جديد"}</DialogTitle></DialogHeader>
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
                <Label>رابط الصورة</Label>
                <Input value={editing.image} onChange={(e) => setEditing({ ...editing, image: e.target.value })} dir="ltr" />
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
