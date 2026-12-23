import { useState } from "react";
import { getRouteApi, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { DatabaseBackup, Download, Loader2, CheckCircle2, Cloud } from "lucide-react";
import { toast } from "sonner";
import { adminTriggerBackup } from "@/lib/server-fns";
import { PageHeader } from "@/components/admin/AdminUi";
import { Button } from "@/components/ui/button";

const routeApi = getRouteApi("/admin/backup");

function downloadJsonFile(filename, jsonString) {
  const blob = new Blob([jsonString], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function BackupScreen() {
  const router = useRouter();
  const { backups = [] } = routeApi.useLoaderData();
  const triggerFn = useServerFn(adminTriggerBackup);
  const [running, setRunning] = useState(false);
  const [latestSnapshot, setLatestSnapshot] = useState(null);

  const handleBackupNow = async () => {
    setRunning(true);
    try {
      const result = await triggerFn();
      setLatestSnapshot(result);
      toast.success(
        result?.storageUploaded
          ? "تم إنشاء النسخة الاحتياطية ورفعها إلى Supabase Storage بنجاح"
          : "تم إنشاء لقطة النسخ الاحتياطي بنجاح ويمكنك تحميلها محلياً",
      );
      router.invalidate();
    } catch (err) {
      toast.error(err?.message || "تعذر إنشاء النسخة الاحتياطية");
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: "لوحة التحكم", to: "/admin" }, { label: "النسخ الاحتياطي" }]}
        title="النسخ الاحتياطي"
        subtitle="أخذ نسخة احتياطية فورية لبيانات المتجر (مع استبعاد كلمات المرور ورموز الأمان)"
        action={
          <Button onClick={handleBackupNow} disabled={running} className="min-h-[44px] gap-2">
            {running ? <Loader2 size={16} className="animate-spin" /> : <DatabaseBackup size={16} />}
            نسخ احتياطي الآن
          </Button>
        }
      />

      {latestSnapshot && (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 size={20} className="text-emerald-700 shrink-0 mt-0.5" />
            <div className="text-sm">
              <p className="font-bold text-foreground">تم إنشاء النسخة بنجاح</p>
              <p className="text-xs text-muted-foreground" dir="ltr">
                {latestSnapshot.backupId}
              </p>
            </div>
          </div>
          {latestSnapshot.snapshotJson && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                downloadJsonFile(
                  `fresh-backup-${new Date().toISOString().slice(0, 10)}.json`,
                  latestSnapshot.snapshotJson,
                )
              }
              className="gap-1.5 min-h-[40px]"
            >
              <Download size={15} /> تحميل ملف JSON
            </Button>
          )}
        </div>
      )}

      <section className="space-y-3">
        <h2 className="font-bold text-base">سجل النسخ الاحتياطية الأخيرة</h2>
        {backups.length === 0 ? (
          <div className="text-center py-16 border border-dashed border-border rounded-2xl space-y-2">
            <Cloud className="mx-auto text-muted-foreground" size={32} />
            <p className="text-sm text-muted-foreground">
              لا توجد نسخ احتياطية مسجلة بعد. اضغط «نسخ احتياطي الآن» لإنشاء أول نسخة.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {backups.map((b) => (
              <div key={b.id} className="rounded-2xl border border-border bg-card p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-semibold text-secondary-foreground">
                      {b.type || "نسخة"}
                    </span>
                    <span className="font-semibold text-sm" dir="ltr">{b.backupId}</span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    بواسطة: {b.actorEmail || "النظام"} ·{" "}
                    <span className="tabular-nums">
                      {new Date(b.createdAt).toLocaleString("ar-SA", { dateStyle: "short", timeStyle: "short" })}
                    </span>
                  </p>
                </div>
                <div className="text-xs">
                  {b.storageUploaded ? (
                    <span className="rounded-full bg-success-soft text-success px-2.5 py-1 font-semibold">
                      مرفوعة على السحابة
                    </span>
                  ) : (
                    <span className="rounded-full bg-muted text-muted-foreground px-2.5 py-1 font-semibold">
                      محليّة / مسجلة
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
