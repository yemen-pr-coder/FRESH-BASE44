import { useRef, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Download, Upload, FileSpreadsheet, Loader2, CheckCircle2, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { adminExportProductsCsv, adminImportProductsCsv } from "@/lib/server-fns";
import { parseProductsCsv } from "@/lib/adminCsv";
import { PageHeader } from "@/components/admin/AdminUi";
import { Button } from "@/components/ui/button";
import { formatSar } from "@/lib/money";

export function ImportExportScreen() {
  const router = useRouter();
  const exportFn = useServerFn(adminExportProductsCsv);
  const importFn = useServerFn(adminImportProductsCsv);
  const fileRef = useRef(null);

  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [csvText, setCsvText] = useState("");
  const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState(null);

  const handleExport = async () => {
    setExporting(true);
    try {
      const res = await exportFn();
      const blob = new Blob([res.csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = res.filename || "fresh-products.csv";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(`تم تصدير ${res.count} منتج إلى CSV بنجاح`);
    } catch (err) {
      toast.error(err?.message || "تعذر تصدير المنتجات");
    } finally {
      setExporting(false);
    }
  };

  const handleFileChange = async (file) => {
    if (!file) return;
    const text = await file.text();
    const parsed = parseProductsCsv(text);
    setFileName(file.name);
    setCsvText(text);
    setPreview(parsed);
  };

  const handleImportCommit = async () => {
    if (!csvText || !preview?.rows?.length) {
      toast.error("اختر ملف CSV صالحاً أولاً");
      return;
    }
    setImporting(true);
    try {
      const res = await importFn({ data: { csvText } });
      toast.success(`تم استيراد ${res.importedCount} وتحديث ${res.updatedCount} منتج بنجاح`);
      setPreview(null);
      setCsvText("");
      setFileName("");
      router.invalidate();
    } catch (err) {
      toast.error(err?.message || "تعذر استيراد الملف");
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: "لوحة التحكم", to: "/admin" }, { label: "استيراد وتصدير" }]}
        title="استيراد وتصدير المنتجات (CSV)"
        subtitle="تصدير الكتالوج الحالي إلى Excel/CSV أو استيراد وتحديث منتجات جديدة"
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-2xl border border-border bg-card p-5 space-y-4">
          <div className="flex items-center gap-2">
            <FileSpreadsheet size={20} className="text-primary" />
            <h2 className="font-bold text-base">تصدير المنتجات</h2>
          </div>
          <p className="text-sm text-muted-foreground leading-relaxed">
            تحميل جميع المنتجات بترميز UTF-8 (متوافق مباشرة مع Microsoft Excel باللغة العربية) متضمناً الأسعار والمخزون والفئات.
          </p>
          <Button type="button" onClick={handleExport} disabled={exporting} className="min-h-[44px] gap-2">
            {exporting ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
            تصدير جميع المنتجات (CSV)
          </Button>
        </section>

        <section className="rounded-2xl border border-border bg-card p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Upload size={20} className="text-primary" />
            <h2 className="font-bold text-base">استيراد منتجات من CSV</h2>
          </div>
          <p className="text-sm text-muted-foreground leading-relaxed">
            ارفع ملف CSV بنفس أعمدة التصدير (<code dir="ltr">name, categoryId, priceHalalas, unit, unitLabel, step, stock</code>).
          </p>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFileChange(f);
              e.target.value = "";
            }}
          />
          <Button
            type="button"
            variant="outline"
            onClick={() => fileRef.current?.click()}
            className="min-h-[44px] gap-2"
          >
            <Upload size={16} /> اختيار ملف CSV للمعاينة
          </Button>
          {fileName && (
            <p className="text-xs text-muted-foreground" dir="ltr">
              الملف المختار: {fileName}
            </p>
          )}
        </section>
      </div>

      {preview && (
        <section className="rounded-2xl border border-border bg-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CheckCircle2 size={18} className="text-primary" />
              <h3 className="font-bold text-base">
                معاينة الاستيراد ({preview.rows.length} صف صالح)
              </h3>
            </div>
            <Button
              type="button"
              onClick={handleImportCommit}
              disabled={importing || preview.rows.length === 0}
              className="min-h-[44px] gap-2"
            >
              {importing ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}
              اعتماد واستيراد ({preview.rows.length})
            </Button>
          </div>

          {preview.errors.length > 0 && (
            <div className="rounded-xl border border-warning/40 bg-warning-soft p-3 text-xs space-y-1">
              <p className="font-bold flex items-center gap-1.5">
                <AlertTriangle size={14} /> صفوف بها أخطاء تم تخطيها ({preview.errors.length}):
              </p>
              <ul className="list-disc ps-5 space-y-0.5">
                {preview.errors.slice(0, 5).map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          {preview.rows.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-[14px]">
                <thead className="bg-muted/50 text-muted-foreground">
                  <tr>
                    <th className="text-start font-semibold p-2.5">المنتج</th>
                    <th className="text-start font-semibold p-2.5">الفئة</th>
                    <th className="text-start font-semibold p-2.5">السعر</th>
                    <th className="text-start font-semibold p-2.5">المخزون</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.slice(0, 15).map((row, idx) => (
                    <tr key={idx} className="border-t border-border">
                      <td className="p-2.5 font-semibold">{row.name}</td>
                      <td className="p-2.5 text-xs" dir="ltr">{row.categoryId}</td>
                      <td className="p-2.5 tabular-nums">{formatSar(row.priceHalalas)}</td>
                      <td className="p-2.5 tabular-nums">{row.stock}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
