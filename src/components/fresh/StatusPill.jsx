import { cn } from "@/lib/utils";

export const ORDER_STATUS_LABELS = {
  placed: "تم الطلب",
  confirmed: "مؤكد",
  preparing: "قيد التجهيز",
  out_for_delivery: "خرج للتوصيل",
  delivered: "تم التوصيل",
  cancelled: "ملغي",
};

const TONES = {
  placed: "bg-info-soft text-info",
  confirmed: "bg-info-soft text-info",
  preparing: "bg-warning-soft text-warning",
  out_for_delivery: "bg-warning-soft text-warning",
  delivered: "bg-success-soft text-success",
  cancelled: "bg-destructive-soft text-destructive",
};

// Small status chip for an order, shared by the orders list and the detail page.
export function StatusPill({ status, className }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-pill px-2.5 py-1 text-2xs font-bold",
        TONES[status] || "bg-secondary text-muted-foreground",
        className
      )}
    >
      {ORDER_STATUS_LABELS[status] || status}
    </span>
  );
}