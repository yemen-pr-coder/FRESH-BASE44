import { useState } from "react";
import { getRouteApi, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  adminCreateCategory, adminUpdateCategory, adminDeleteCategory,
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
import { useAuth } from "@/lib/AuthContext";
import { hasPermission, PERMISSIONS } from "@/lib/rbac";

const routeApi = getRouteApi("/admin/categories");

function emptyForm() {
  return { name: "", emoji: "", slug: "", active: true, sortOrder: 0 };
}

export function CategoriesScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const canEdit = hasPermission(user, PERMISSIONS.PRODUCTS_EDIT);
  const canDelete = hasPermission(user, PERMISSIONS.PRODUCTS_DELETE);
  const { categories, products } = routeApi.useLoaderData();
  const createFn = useServerFn(adminCreateCategory);
  const updateFn = useServerFn(adminUpdateCategory);
  const deleteFn = useServerFn(adminDeleteCategory);

  const [form, setForm] = useState(emptyForm());
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);

  const countBy = (slug) => products.filter((p) => p.categoryId === slug).length;

  const create = async (e) => {
    e.preventDefault();
    if (!canEdit) return;
    if (!form.name.trim() || !form.slug.trim()) {
      toast.error("الاسم والمعرف مطلوبان");
      return;
    }
    setSaving(true);
    try {
      await createFn({ data: form });
      toast.success("تم إنشاء الفئة");
      setForm(emptyForm());
      router.invalidate();
    } catch (err) {
      toast.error(err?.message || "تعذر الحفظ");
    } finally {
      setSaving(false);
    }
  };

  const saveEdit = async () => {
    if (!editing || !canEdit) return;
    setSaving(true);
    try {
      const { id, ...patch } = editing;
      await updateFn({ data: { id, ...patch } });
      toast.success("تم تحديث الفئة");
      setEditing(null);
      router.invalidate();
    } catch {
      toast.error("تعذر التحديث");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id, count) => {
    if (!canDelete) return;
    if (count > 0) {
      toast.error("لا يمكن حذف فئة تحتوي على منتجات");
      return;
    }
    try {
      await deleteFn({ data: { id } });
      toast.success("تم حذف الفئة");
      router.invalidate();
    } catch {
      toast.error("تعذر الحذف");
    }
  };

  return (
    <div>
      <PageHeader title="الفئات" subtitle={`${categories.length} فئة`} />

      {canEdit && (
        <form onSubmit={create} className="rounded-2xl border border-border bg-card p-4 mb-6 max-w-xl">
          <p className="font-bold text-sm mb-3">إضافة فئة جديدة</p>
          <div className="grid sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <Label className="text-xs">الاسم *</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">المعرف (slug) *</Label>
              <Input value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} dir="ltr" placeholder="fruits" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">إيموجي</Label>
              <Input value={form.emoji} onChange={(e) => setForm({ ...form, emoji: e.target.value })} />
            </div>
          </div>
          <Button type="submit" disabled={saving} className="mt-3 min-h-[44px]">
            <Plus size={16} /> إضافة
          </Button>
        </form>
      )}

      <div className="space-y-2">
        {categories.length === 0 ? (
          <div className="text-center text-sm text-muted-foreground py-16 border border-dashed border-border rounded-2xl">
            لا توجد فئات.
          </div>
        ) : categories.map((c) => (
          <div key={c.id} className="rounded-2xl border border-border bg-card p-3 flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-muted grid place-items-center text-2xl">{c.emoji}</div>
            <div className="flex-1 min-w-0">
              <p className="font-semibold">{c.name}</p>
              <p className="text-xs text-muted-foreground" dir="ltr">{c.slug} · {countBy(c.slug)} منتجات</p>
            </div>
            {canEdit && (
              <>
                <Switch checked={c.active} onCheckedChange={async (v) => { await updateFn({ data: { id: c.id, active: v } }); router.invalidate(); }} />
                <button type="button" onClick={() => setEditing({ id: c.id, name: c.name, emoji: c.emoji, slug: c.slug, active: c.active, sortOrder: c.sortOrder || 0 })} aria-label="تعديل" className="p-2 min-h-[44px] min-w-[44px] grid place-items-center hover:bg-muted rounded-lg">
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
                    <AlertDialogTitle>حذف الفئة</AlertDialogTitle>
                    <AlertDialogDescription>
                      {countBy(c.slug) > 0 ? "لا يمكن حذف فئة تحتوي على منتجات." : `سيتم حذف "${c.name}" نهائياً.`}
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>إلغاء</AlertDialogCancel>
                    <AlertDialogAction onClick={() => remove(c.id, countBy(c.slug))} disabled={countBy(c.slug) > 0}>تأكيد الحذف</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            )}
          </div>
        ))}
      </div>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>تعديل الفئة</DialogTitle>
          </DialogHeader>
          {editing && (
            <div className="space-y-3">
              <div className="space-y-1">
                <Label>الاسم</Label>
                <Input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label>إيموجي</Label>
                <Input value={editing.emoji} onChange={(e) => setEditing({ ...editing, emoji: e.target.value })} />
              </div>
              <div className="flex items-center gap-2">
                <Switch checked={editing.active} onCheckedChange={(v) => setEditing({ ...editing, active: v })} id="cactive" />
                <Label htmlFor="cactive">نشطة</Label>
              </div>
            </div>
          )}
          <DialogFooter>
            <DialogClose asChild><Button variant="outline">إلغاء</Button></DialogClose>
            <Button onClick={saveEdit} disabled={saving}>حفظ</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
