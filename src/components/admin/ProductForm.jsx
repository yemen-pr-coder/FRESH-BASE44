import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { adminCreateProduct, adminUpdateProduct } from "@/lib/server-fns";
import { validateProduct, PRODUCT_UNITS } from "@/lib/adminValidation";
import { ProductImageUploader } from "@/components/admin/ProductImageUploader";
import { formatSar } from "@/lib/money";

const UNIT_LABELS = { kg: "كيلو", piece: "حبة", bundle: "حزمة", box: "صندوق" };

export function ProductForm({ product, categories }) {
  const navigate = useNavigate();
  const createFn = useServerFn(adminCreateProduct);
  const updateFn = useServerFn(adminUpdateProduct);
  const [form, setForm] = useState({
    name: product?.name ?? "",
    nameEn: product?.nameEn ?? "",
    categoryId: product?.categoryId ?? categories[0]?.slug ?? "",
    image: product?.image ?? "",
    variantImages: {
      kg: product?.variantImages?.kg ?? "",
      half_kg: product?.variantImages?.half_kg ?? "",
      box: product?.variantImages?.box ?? "",
    },
    unit: product?.unit ?? "kg",
    unitLabel: product?.unitLabel ?? "الكيلو",
    step: product?.step ?? 0.5,
    priceHalalas: product?.priceHalalas ?? "",
    stock: product?.stock ?? 0,
    active: product?.active ?? true,
    description: product?.description ?? "",
    tags: (product?.tags || []).join(", "),
    expiryDate: product?.expiryDate ?? "",
  });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const onUnitChange = (unit) => {
    const step = unit === "kg" ? 0.5 : 1;
    const unitLabel = UNIT_LABELS[unit] || "";
    setForm((f) => ({ ...f, unit, step, unitLabel }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleanedVariants = Object.fromEntries(
      Object.entries(form.variantImages || {}).filter(([, val]) => Boolean(String(val || "").trim())),
    );
    const payload = {
      ...form,
      variantImages: cleanedVariants,
      priceHalalas: Number(form.priceHalalas),
      stock: Number(form.stock),
      step: Number(form.step),
      tags: form.tags.split(",").map((t) => t.trim()).filter(Boolean),
    };
    const { errors: errs, valid } = validateProduct(payload);
    setErrors(errs);
    if (!valid) {
      toast.error("راجع الحقول المطلوبة");
      return;
    }
    setSaving(true);
    try {
      if (product) {
        await updateFn({ data: { id: product.id, ...payload } });
        toast.success("تم تحديث المنتج");
      } else {
        await createFn({ data: payload });
        toast.success("تم إنشاء المنتج");
      }
      navigate({ to: "/admin/products" });
    } catch (err) {
      toast.error(err?.message || "تعذر الحفظ");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4 max-w-2xl">
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="الاسم (عربي) *" error={errors.name}>
          <Input value={form.name} onChange={(e) => set("name", e.target.value)} />
        </Field>
        <Field label="الاسم (إنجليزي)">
          <Input value={form.nameEn} onChange={(e) => set("nameEn", e.target.value)} dir="ltr" />
        </Field>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="الفئة *" error={errors.categoryId}>
          <Select value={form.categoryId} onValueChange={(v) => set("categoryId", v)}>
            <SelectTrigger><SelectValue placeholder="اختر الفئة" /></SelectTrigger>
            <SelectContent>
              {categories.map((c) => (
                <SelectItem key={c.id} value={c.slug}>{c.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="الوحدة *" error={errors.unit}>
          <Select value={form.unit} onValueChange={onUnitChange}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {PRODUCT_UNITS.map((u) => (
                <SelectItem key={u} value={u}>{UNIT_LABELS[u]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>

      <div className="grid sm:grid-cols-3 gap-4">
        <Field label="السعر (هللة) *" error={errors.priceHalalas} hint={form.priceHalalas ? formatSar(Number(form.priceHalalas)) : ""}>
          <Input type="number" value={form.priceHalalas} onChange={(e) => set("priceHalalas", e.target.value)} />
        </Field>
        <Field label="المخزون *" error={errors.stock}>
          <Input type="number" step="0.5" value={form.stock} onChange={(e) => set("stock", e.target.value)} />
        </Field>
        <Field label="خطوة الكمية *" error={errors.step}>
          <Input type="number" step="0.5" value={form.step} onChange={(e) => set("step", e.target.value)} />
        </Field>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="اسم الوحدة (عربي) *">
          <Input value={form.unitLabel} onChange={(e) => set("unitLabel", e.target.value)} />
        </Field>
        <Field label="تاريخ انتهاء الصلاحية" error={errors.expiryDate}>
          <Input type="date" value={form.expiryDate} onChange={(e) => set("expiryDate", e.target.value)} />
        </Field>
      </div>

      <ProductImageUploader
        mainImage={form.image}
        variantImages={form.variantImages}
        onMainChange={(url) => set("image", url)}
        onVariantChange={(slot, url) =>
          setForm((f) => ({
            ...f,
            variantImages: { ...(f.variantImages || {}), [slot]: url },
          }))
        }
      />

      <Field label="الوسوم (مفصولة بفاصلة)" hint="featured, seasonal, popular">
        <Input value={form.tags} onChange={(e) => set("tags", e.target.value)} />
      </Field>

      <Field label="الوصف">
        <Textarea value={form.description} onChange={(e) => set("description", e.target.value)} rows={3} />
      </Field>

      <div className="flex items-center gap-3">
        <Switch checked={form.active} onCheckedChange={(v) => set("active", v)} id="active" />
        <Label htmlFor="active">منتج نشط (ظاهر في المتجر)</Label>
      </div>

      <div className="flex gap-2 pt-2">
        <Button type="submit" disabled={saving} className="min-h-[44px]">
          {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
          {product ? "حفظ التعديلات" : "إنشاء المنتج"}
        </Button>
        <Button type="button" variant="outline" onClick={() => navigate({ to: "/admin/products" })} className="min-h-[44px]">
          إلغاء
        </Button>
      </div>
    </form>
  );
}

function Field({ label, error, hint, children }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-sm">{label}</Label>
      {children}
      {error ? (
        <p className="text-xs text-destructive">{error}</p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}