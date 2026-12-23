import { useRef, useState } from "react";
import { getRouteApi, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Save, Upload, Loader2, Store } from "lucide-react";
import { toast } from "sonner";
import { adminUpdateStoreSettings } from "@/lib/server-fns";
import { PageHeader } from "@/components/admin/AdminUi";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { validateStoreSettings } from "@/lib/adminValidation";
import { resolveMediaUrl } from "@/lib/mediaUrl";

const routeApi = getRouteApi("/admin/settings");

export function AdminSettingsScreen() {
  const router = useRouter();
  const { settings } = routeApi.useLoaderData();
  const updateFn = useServerFn(adminUpdateStoreSettings);
  const fileRef = useRef(null);

  const [form, setForm] = useState({
    storeName: settings?.storeName || "FRESH",
    logo: settings?.logo || "",
    phone: settings?.phone || "",
    email: settings?.email || "",
    addressLine: settings?.addressLine || "",
    openingHours: settings?.openingHours || "",
    isOpen: settings?.isOpen !== false,
    vatPercent: String(Math.round((Number(settings?.vatRate ?? 0.15)) * 10000) / 100),
    minOrderSar: String((Number(settings?.minOrderHalalas ?? 2000) / 100).toFixed(2)),
    deliveryFeeSar: String((Number(settings?.deliveryFeeHalalas ?? 1500) / 100).toFixed(2)),
    freeDeliveryOverSar: String((Number(settings?.freeDeliveryOverHalalas ?? 10000) / 100).toFixed(2)),
  });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  const handleUploadLogo = async (file) => {
    if (!file) return;
    setUploadingLogo(true);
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
        throw new Error(json?.error || "فشل رفع الشعار");
      }
      setForm((prev) => ({ ...prev, logo: json.path || json.publicUrl }));
      toast.success("تم رفع الشعار بنجاح");
    } catch (err) {
      toast.error(err?.message || "تعذر رفع الشعار");
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const payload = {
      storeName: form.storeName.trim(),
      logo: form.logo.trim(),
      phone: form.phone.trim(),
      email: form.email.trim(),
      addressLine: form.addressLine.trim(),
      openingHours: form.openingHours.trim(),
      isOpen: Boolean(form.isOpen),
      vatRate: Math.max(0, Math.min(1, Number(form.vatPercent || 0) / 100)),
      minOrderHalalas: Math.max(0, Math.round(Number(form.minOrderSar || 0) * 100)),
      deliveryFeeHalalas: Math.max(0, Math.round(Number(form.deliveryFeeSar || 0) * 100)),
      freeDeliveryOverHalalas: Math.max(0, Math.round(Number(form.freeDeliveryOverSar || 0) * 100)),
    };

    const validation = validateStoreSettings(payload);
    setErrors(validation.errors);
    if (!validation.valid) {
      toast.error("تحقق من الحقول المدخلة");
      return;
    }

    setSaving(true);
    try {
      await updateFn({ data: payload });
      toast.success("تم حفظ إعدادات المتجر بنجاح");
      router.invalidate();
    } catch (err) {
      toast.error(err?.message || "تعذر حفظ الإعدادات");
    } finally {
      setSaving(false);
    }
  };

  const logoPreview = form.logo ? resolveMediaUrl(form.logo) : "";

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: "لوحة التحكم", to: "/admin" }, { label: "إعدادات المتجر" }]}
        title="إعدادات المتجر"
        subtitle="التحكم في بيانات المتجر والضريبة ورسوم التوصيل وساعات العمل"
      />

      <form onSubmit={handleSubmit} className="space-y-6 max-w-3xl">
        <section className="rounded-2xl border border-border bg-card p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Store size={18} className="text-primary" />
              <h2 className="font-bold text-base">الهوية والتواصل</h2>
            </div>
            <div className="flex items-center gap-2">
              <Switch
                id="store-is-open"
                checked={form.isOpen}
                onCheckedChange={(v) => setForm((p) => ({ ...p, isOpen: v }))}
              />
              <Label htmlFor="store-is-open" className="text-sm font-semibold">
                {form.isOpen ? "المتجر مفتوح لاستقبال الطلبات" : "المتجر مغلق مؤقتاً"}
              </Label>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="store-name">اسم المتجر *</Label>
              <Input
                id="store-name"
                value={form.storeName}
                onChange={(e) => setForm((p) => ({ ...p, storeName: e.target.value }))}
              />
              {errors.storeName && <p className="text-xs text-destructive">{errors.storeName}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="store-hours">ساعات العمل</Label>
              <Input
                id="store-hours"
                value={form.openingHours}
                onChange={(e) => setForm((p) => ({ ...p, openingHours: e.target.value }))}
                placeholder="٨ص – ١٢م يومياً"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="store-phone">رقم الهاتف</Label>
              <Input
                id="store-phone"
                dir="ltr"
                value={form.phone}
                onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="store-email">البريد الإلكتروني</Label>
              <Input
                id="store-email"
                type="email"
                dir="ltr"
                value={form.email}
                onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
              />
              {errors.email && <p className="text-xs text-destructive">{errors.email}</p>}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="store-address">العنوان</Label>
            <Input
              id="store-address"
              value={form.addressLine}
              onChange={(e) => setForm((p) => ({ ...p, addressLine: e.target.value }))}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="store-logo">شعار المتجر (Logo)</Label>
            <div className="flex flex-wrap items-center gap-3">
              {logoPreview ? (
                <img
                  src={logoPreview}
                  alt="شعار المتجر"
                  loading="lazy"
                  className="h-14 w-14 rounded-xl border border-border object-cover bg-muted"
                />
              ) : null}
              <div className="flex-1 min-w-[220px] flex gap-2">
                <Input
                  id="store-logo"
                  dir="ltr"
                  value={form.logo}
                  onChange={(e) => setForm((p) => ({ ...p, logo: e.target.value }))}
                  placeholder="https://... أو مسار الصورة"
                />
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/avif"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadLogo(f);
                    e.target.value = "";
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  disabled={uploadingLogo}
                  onClick={() => fileRef.current?.click()}
                  className="shrink-0 gap-1.5 min-h-[40px]"
                >
                  {uploadingLogo ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
                  رفع شعار
                </Button>
              </div>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-border bg-card p-5 space-y-4">
          <h2 className="font-bold text-base">التسعير والضريبة والتوصيل</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="store-vat">نسبة الضريبة (٪)</Label>
              <Input
                id="store-vat"
                type="number"
                step="0.5"
                min="0"
                max="100"
                dir="ltr"
                value={form.vatPercent}
                onChange={(e) => setForm((p) => ({ ...p, vatPercent: e.target.value }))}
              />
              {errors.vatRate && <p className="text-xs text-destructive">{errors.vatRate}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="store-min">الحد الأدنى للطلب (ريال)</Label>
              <Input
                id="store-min"
                type="number"
                step="1"
                min="0"
                dir="ltr"
                value={form.minOrderSar}
                onChange={(e) => setForm((p) => ({ ...p, minOrderSar: e.target.value }))}
              />
              {errors.minOrderHalalas && <p className="text-xs text-destructive">{errors.minOrderHalalas}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="store-fee">رسوم التوصيل (ريال)</Label>
              <Input
                id="store-fee"
                type="number"
                step="1"
                min="0"
                dir="ltr"
                value={form.deliveryFeeSar}
                onChange={(e) => setForm((p) => ({ ...p, deliveryFeeSar: e.target.value }))}
              />
              {errors.deliveryFeeHalalas && <p className="text-xs text-destructive">{errors.deliveryFeeHalalas}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="store-free">توصيل مجاني فوق (ريال)</Label>
              <Input
                id="store-free"
                type="number"
                step="1"
                min="0"
                dir="ltr"
                value={form.freeDeliveryOverSar}
                onChange={(e) => setForm((p) => ({ ...p, freeDeliveryOverSar: e.target.value }))}
              />
              {errors.freeDeliveryOverHalalas && (
                <p className="text-xs text-destructive">{errors.freeDeliveryOverHalalas}</p>
              )}
            </div>
          </div>
        </section>

        <div className="flex justify-end">
          <Button type="submit" disabled={saving} className="min-h-[44px] gap-2 px-6">
            {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
            حفظ الإعدادات
          </Button>
        </div>
      </form>
    </div>
  );
}
