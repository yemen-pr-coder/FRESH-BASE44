import { Loader2 } from "lucide-react";

export function RefreshIndicator({ pull, refreshing }) {
  if (!refreshing && pull <= 0) return null;
  const ready = pull > 60;
  return (
    <div
      className="flex items-center justify-center gap-2 py-2 text-xs text-muted-foreground select-none"
      aria-live="polite"
    >
      <Loader2 size={16} className={refreshing ? "animate-spin" : ""} />
      {refreshing ? "جارٍ التحديث..." : ready ? "حرّر للتحديث" : "اسحب للتحديث"}
    </div>
  );
}