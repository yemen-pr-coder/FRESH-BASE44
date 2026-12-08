import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Save, X } from "lucide-react";
import { toast } from "sonner";
import { adminUpdateStoreSettings } from "@/lib/server-fns";
import { validateStoreSettings } from "@/lib/adminValidation";
import { sarToHalalas } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

const TEXT_FIELDS = [
  { key: "storeName", label: "اسم المتجر", maxLength: 60 },
  { key: "logo", label: "رابط الشعار", dir: "ltr", maxLength: 500 },
  { key: "phone", label: "رقم التواصل", dir: "ltr", maxLength: 40 },
  { key: "email", label: "البريد الإلكتروني", dir: "ltr", maxLength: 120 },
  { key: "addressLine", label: "العنوان", maxLength: 200 },
  { key: "openingHours", label: "ساعات العمل", maxLength: 120 },
];

// halalas (stored) <-> riyals (form input)
function toForm(s) {
  return {
    storeName: s.storeName ?? "",
    logo: s.logo ?? "",
    phone: s.phone ?? "",
    email: s.email ?? "",
    addressLine: s.addressLine ?? "",
    openingHours: s.openingHours ?? "",
    isOpen: s.isOpen !== false,
    minOrder: ((s.minOrderHalalas ?? 0) / 100).toString(),
    deliveryFee: ((s.deliveryFeeHalalas ?? 0) / 100).toString(),
  };
}

function toPayload(f) {
  return {
    storeName: f.storeName.trim(),
    logo: f.logo.trim(),
    phone: f.phone.trim(),
    email: f.email.trim(),
    addressLine: f.addressLine.trim(),
    openingHours: f.openingHours.trim(),
    isOpen: f.isOpen,
    minOrderHalalas: sarToHalalas(f.minOrder),
    deliveryFeeHalalas: sarToHalalas(f.deliveryFee),
  };
}

// Admin-only store configuration form. Tracks unsaved changes, validates
// client-side for feedback (the server re-validates and re-authorizes), and
// warns before abandoning edits.
export function StoreSettingsForm({ initial }) {
  const save = useServerFn(adminUpdateStoreSettings);
  const [baseline, setBaseline] = useState(() => toForm(initial));
  const [form, setForm] = useState(() => toForm(initial));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const dirty = useMemo(
    () => JSON.stringify(form) !== JSON.stringify(baseline),
    [form, baseline]
  );

  useEffect(() => {
    if (!dirty) return;
    const handler = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));

  const submit = async (e) => {
    e.preventDefault();
    const payload = toPayload(form);
    const { errors: found, valid } = validateStoreSettings(payload);
    setErrors(found);
    if (!valid) {
      toast.error("يرجى تصحيح الحقول المطلوبة");
      return;
    }
    setSaving(true);
    try {
      const saved = await save({ data: payload });
      const next = toForm({ ...payload, ...saved });
      setBaseline(next);
      setForm(next);
      toast.success("تم حفظ إعدادات المتجر");
    } catch (err) {
      toast.error(err?.message || "تعذر حفظ الإعدادات");
    } finally {
      setSaving(false);
    }
  };

  const cancel = () => {
    if (dirty && !window.confirm("لديك تغييرات غير محفوظة. هل تريد تجاهلها؟")) return;
    setForm(baseline);
    setErrors({});
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid sm:grid-cols-2 gap-3">
        {TEXT_FIELDS.map((f) => (
          <div key={f.key} className="space-y-1">
            <Label className="text-xs">{f.label}</Label>
            <Input
              dir={f.dir}
              maxLength={f.maxLength}
              value={form[f.key]}
              onChange={(e) => set(f.key, e.target.value)}
            />
            {errors[f.key] && <p className="text-xs text-destructive">{errors[f.key]}</p>}
          </div>
        ))}
        <div className="space-y-1">
          <Label className="text-xs">الحد الأدنى للطلب (ر.س)</Label>
          <Input
            dir="ltr"
            type="number"
            min="0"
            step="0.25"
            value={form.minOrder}
            onChange={(e) => set("minOrder", e.target.value)}
          />
          {errors.minOrderHalalas && (
            <p className="text-xs text-destructive">{errors.minOrderHalalas}</p>
          )}
        </div>
        <div className="space-y-1">
          <Label className="text-xs">رسوم التوصيل (ر.س)</Label>
          <Input
            dir="ltr"
            type="number"
            min="0"
            step="0.25"
            value={form.deliveryFee}
            onChange={(e) => set("deliveryFee", e.target.value)}
          />
          {errors.deliveryFeeHalalas && (
            <p className="text-xs text-destructive">{errors.deliveryFeeHalalas}</p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-3 rounded-xl border border-border p-3">
        <div className="flex-1">
          <Label className="text-sm">المتجر مفتوح</Label>
          <p className="text-xs text-muted-foreground">إظهار أن المتجر يستقبل الطلبات حالياً</p>
        </div>
        <Switch checked={form.isOpen} onCheckedChange={(v) => set("isOpen", v)} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={saving || !dirty} className="min-h-[44px]">
          <Save size={16} /> {saving ? "جارٍ الحفظ..." : "حفظ"}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={cancel}
          disabled={saving}
          className="min-h-[44px]"
        >
          <X size={16} /> إلغاء
        </Button>
        {dirty && <span className="text-xs text-muted-foreground">تغييرات غير محفوظة</span>}
      </div>
    </form>
  );
}