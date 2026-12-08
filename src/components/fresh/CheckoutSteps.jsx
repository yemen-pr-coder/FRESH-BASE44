import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

const STEPS = ["العنوان", "المراجعة", "الدفع"];

// Progress indicator for the three checkout screens. `current` is the
// zero-based index of the active step.
export function CheckoutSteps({ current }) {
  return (
    <ol className="flex items-center gap-2" aria-label="خطوات إتمام الطلب">
      {STEPS.map((label, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <li key={label} className="flex flex-1 items-center gap-2">
            <span
              className={cn(
                "grid h-7 w-7 shrink-0 place-items-center rounded-full text-2xs font-bold",
                done && "bg-action text-action-foreground",
                active && "bg-primary text-primary-foreground",
                !done && !active && "bg-secondary text-muted-foreground"
              )}
              aria-current={active ? "step" : undefined}
            >
              {done ? <Check size={14} aria-hidden="true" /> : i + 1}
            </span>
            <span
              className={cn(
                "text-2xs font-semibold",
                active || done ? "text-foreground" : "text-muted-foreground"
              )}
            >
              {label}
            </span>
            {i < STEPS.length - 1 && (
              <span
                className={cn("h-px flex-1", done ? "bg-action/50" : "bg-border")}
                aria-hidden="true"
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}