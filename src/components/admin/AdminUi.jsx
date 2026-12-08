import { cn } from "@/lib/utils";

export function PageHeader({ title, subtitle, action }) {
  return (
    <div className="flex items-start justify-between gap-3 mb-6">
      <div>
        <h1 className="font-bold text-2xl">{title}</h1>
        {subtitle && <p className="text-sm text-muted-foreground mt-1">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function StatCard({ label, value, hint, tone = "default" }) {
  const tones = {
    default: "bg-card border-border",
    primary: "bg-secondary border-primary/20",
    warning: "bg-warning-soft border-warning/30",
    success: "bg-success-soft border-success/30",
    danger: "bg-destructive-soft border-destructive/25",
  };
  return (
    <div className={cn("rounded-2xl border p-4", tones[tone])}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="font-bold text-2xl mt-1">{value}</p>
      {hint && <p className="text-xs text-muted-foreground mt-1">{hint}</p>}
    </div>
  );
}

const STATUS_LABELS = {
  placed: "تم الطلب",
  confirmed: "مؤكد",
  preparing: "قيد التجهيز",
  out_for_delivery: "خرج للتوصيل",
  delivered: "تم التوصيل",
  cancelled: "ملغي",
};

const STATUS_TONES = {
  placed: "bg-muted text-foreground",
  confirmed: "bg-info-soft text-info",
  preparing: "bg-warning-soft text-warning",
  out_for_delivery: "bg-action/10 text-action",
  delivered: "bg-success-soft text-success",
  cancelled: "bg-destructive-soft text-destructive",
};

export function StatusBadge({ status }) {
  return (
    <span className={cn("inline-block rounded-full px-2.5 py-1 text-xs font-semibold", STATUS_TONES[status] || "bg-muted")}>
      {STATUS_LABELS[status] || status}
    </span>
  );
}

export { STATUS_LABELS };