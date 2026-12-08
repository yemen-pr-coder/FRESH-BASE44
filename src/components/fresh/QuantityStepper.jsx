import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatQty } from "@/lib/money";

export function QuantityStepper({
  value,
  step = 1,
  min = step,
  onInc,
  onDec,
  size = "md",
}) {
  const pad = size === "sm" ? "p-1.5" : "p-2";
  const icon = size === "sm" ? 15 : 18;
  return (
    <div className="flex items-center gap-2 select-none">
      <button
        type="button"
        onClick={onInc}
        aria-label="زيادة الكمية"
        className={cn(
          "bg-action text-action-foreground rounded-full shadow-sm active:scale-95 transition min-h-[44px] min-w-[44px] grid place-items-center select-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-action",
          pad
        )}
      >
        <Plus size={icon} />
      </button>
      <span className="font-bold text-sm min-w-[2.75rem] text-center tabular-nums select-none">
        {formatQty(value, step)}
      </span>
      <button
        type="button"
        onClick={onDec}
        disabled={value <= min}
        aria-label="إنقاص الكمية"
        className={cn(
          "bg-muted text-foreground rounded-full shadow-sm active:scale-95 transition disabled:opacity-40 disabled:active:scale-100 min-h-[44px] min-w-[44px] grid place-items-center select-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-action",
          pad
        )}
      >
        <Minus size={icon} />
      </button>
    </div>
  );
}