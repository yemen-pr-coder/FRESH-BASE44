import { memo } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronLeft, AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function AdminBreadcrumbs({ items = [] }) {
  if (!items.length) return null;
  return (
    <nav aria-label="مسار التنقل" className="mb-3 flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1;
        return (
          <span key={`${item.label}-${idx}`} className="inline-flex items-center gap-1.5">
            {idx > 0 && <ChevronLeft size={14} className="text-muted-foreground/70 shrink-0" />}
            {isLast || !item.to ? (
              <span className={cn(isLast ? "font-semibold text-foreground" : "")}>{item.label}</span>
            ) : (
              <Link to={item.to} className="hover:text-foreground transition-colors">
                {item.label}
              </Link>
            )}
          </span>
        );
      })}
    </nav>
  );
}

export function PageHeader({ title, subtitle, action, breadcrumbs }) {
  return (
    <div className="mb-6">
      {Array.isArray(breadcrumbs) && breadcrumbs.length > 0 && (
        <AdminBreadcrumbs items={breadcrumbs} />
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="font-bold text-2xl leading-tight">{title}</h1>
          {subtitle && <p className="text-base text-muted-foreground mt-1">{subtitle}</p>}
        </div>
        {action && <div className="shrink-0 flex flex-wrap items-center gap-2">{action}</div>}
      </div>
    </div>
  );
}

export const StatCard = memo(function StatCard({ label, value, hint, tone = "default", icon: Icon }) {
  const tones = {
    default: "bg-card border-border",
    primary: "bg-secondary/60 border-primary/20",
    warning: "bg-warning-soft border-warning/30",
    success: "bg-success-soft border-success/30",
    danger: "bg-destructive-soft border-destructive/25",
  };
  return (
    <div className={cn("rounded-2xl border p-4 transition-colors", tones[tone] || tones.default)}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        {Icon && <Icon size={16} className="text-muted-foreground shrink-0" />}
      </div>
      <p className="font-bold text-2xl mt-1.5 tabular-nums">{value}</p>
      {hint && <p className="text-xs text-muted-foreground mt-1">{hint}</p>}
    </div>
  );
});

const STATUS_LABELS = {
  placed: "تم الطلب",
  needs_review: "يحتاج مراجعة",
  confirmed: "مؤكد",
  preparing: "قيد التجهيز",
  ready_for_delivery: "جاهز للتوصيل",
  out_for_delivery: "خرج للتوصيل",
  delivered: "تم التوصيل",
  failed_delivery: "تعذر التوصيل",
  returned: "مرتجع",
  cancelled: "ملغي",
};

const STATUS_TONES = {
  placed: "bg-muted text-foreground",
  needs_review: "bg-warning-soft text-warning",
  confirmed: "bg-info-soft text-info",
  preparing: "bg-warning-soft text-warning",
  ready_for_delivery: "bg-info-soft text-info",
  out_for_delivery: "bg-action/10 text-action",
  delivered: "bg-success-soft text-success",
  failed_delivery: "bg-destructive-soft text-destructive",
  returned: "bg-destructive-soft text-destructive",
  cancelled: "bg-destructive-soft text-destructive",
};

export const StatusBadge = memo(function StatusBadge({ status }) {
  return (
    <span className={cn("inline-block rounded-full px-2.5 py-1 text-xs font-semibold", STATUS_TONES[status] || "bg-muted")}>
      {STATUS_LABELS[status] || status}
    </span>
  );
});

export const RETURN_INSPECTION_BADGE_LABELS = {
  inspection_pending: "بانتظار فحص الجودة",
  restock_approved: "أُعيد للمخزون",
  damaged: "تالف / مستبعد",
};

const RETURN_INSPECTION_TONES = {
  inspection_pending: "bg-warning-soft text-warning",
  restock_approved: "bg-success-soft text-success",
  damaged: "bg-destructive-soft text-destructive",
};

export const ReturnInspectionBadge = memo(function ReturnInspectionBadge({ inspectionStatus }) {
  if (!inspectionStatus) return null;
  return (
    <span
      className={cn(
        "inline-block rounded-full px-2.5 py-1 text-xs font-semibold",
        RETURN_INSPECTION_TONES[inspectionStatus] || "bg-muted text-foreground",
      )}
    >
      {RETURN_INSPECTION_BADGE_LABELS[inspectionStatus] || inspectionStatus}
    </span>
  );
});

export function AdminPagination({ page = 1, totalPages = 1, total, onPageChange }) {
  if (totalPages <= 1 && !total) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-sm text-muted-foreground">
      <p className="tabular-nums">
        صفحة <strong className="text-foreground">{page}</strong> من{" "}
        <strong className="text-foreground">{Math.max(1, totalPages)}</strong>
        {typeof total === "number" ? ` (${total} سجل)` : ""}
      </p>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPageChange(Math.max(1, page - 1))}
          className="min-h-[40px]"
        >
          السابق
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={page >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          className="min-h-[40px]"
        >
          التالي
        </Button>
      </div>
    </div>
  );
}

export function AdminTableSkeleton({ rows = 5 }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4 space-y-3" aria-busy="true">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-10 rounded-xl bg-muted/60 animate-pulse" />
      ))}
    </div>
  );
}

export function AdminPageSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true">
      <div className="h-12 w-56 rounded-xl bg-muted/60 animate-pulse" />
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-24 rounded-2xl bg-muted/60 animate-pulse" />
        ))}
      </div>
      <AdminTableSkeleton rows={6} />
    </div>
  );
}

export function AdminErrorState({ message = "تعذر تحميل البيانات", onRetry }) {
  return (
    <div className="rounded-2xl border border-destructive/30 bg-destructive-soft p-6 text-center space-y-3">
      <AlertTriangle size={28} className="mx-auto text-destructive" />
      <p className="text-base font-bold text-foreground">{message}</p>
      {onRetry && (
        <Button type="button" variant="outline" size="sm" onClick={onRetry} className="gap-1.5">
          <RefreshCw size={15} /> إعادة المحاولة
        </Button>
      )}
    </div>
  );
}

export { STATUS_LABELS };