import { formatSar } from "@/lib/money";
import { cn } from "@/lib/utils";

// Shared money summary for the cart and the checkout review. Every number is
// passed in by the caller (cart estimate, or the saved store settings) — this
// component never computes a fee or a total of its own.
export function CartSummary({
  subtotalHalalas,
  deliveryFeeHalalas,
  totalHalalas,
  isFreeDelivery,
  settings,
  className,
}) {
  const threshold = Number(settings?.freeDeliveryOverHalalas) || 0;
  const minOrder = Number(settings?.minOrderHalalas) || 0;
  const remainingForFree = threshold > 0 ? Math.max(0, threshold - subtotalHalalas) : 0;
  const belowMin = minOrder > 0 && subtotalHalalas < minOrder;
  const progress =
    threshold > 0 ? Math.min(100, Math.round((subtotalHalalas / threshold) * 100)) : 0;

  return (
    <div className={cn("fresh-card p-4", className)}>
      <div className="space-y-2 text-sm">
        <Row label="المجموع الفرعي" value={formatSar(subtotalHalalas)} />
        <Row
          label="رسوم التوصيل"
          value={isFreeDelivery ? "مجاني" : formatSar(deliveryFeeHalalas)}
          valueClass={isFreeDelivery ? "font-bold text-action" : undefined}
        />
        <div className="flex items-center justify-between border-t border-border pt-3 text-base font-bold">
          <span>الإجمالي</span>
          <span className="text-primary tabular-nums">{formatSar(totalHalalas)}</span>
        </div>
      </div>

      {threshold > 0 && remainingForFree > 0 && (
        <div className="mt-3 space-y-1.5 border-t border-border pt-3">
          <p className="text-2xs text-muted-foreground">
            أضف <span className="font-bold text-foreground">{formatSar(remainingForFree)}</span>{" "}
            للحصول على توصيل مجاني
          </p>
          <div className="h-1.5 overflow-hidden rounded-pill bg-secondary">
            <div
              className="h-full rounded-pill bg-action transition-[width] duration-slow"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      )}

      {belowMin && (
        <p className="mt-3 rounded-lg bg-warning-soft px-3 py-2 text-2xs font-semibold text-warning">
          الحد الأدنى للطلب {formatSar(minOrder)}
        </p>
      )}
    </div>
  );
}

function Row({ label, value, valueClass }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className={cn("tabular-nums", valueClass)}>{value}</span>
    </div>
  );
}