import { Check } from "lucide-react";
import { formatDateTime } from "@/lib/dates";
import { cn } from "@/lib/utils";

export function OrderTimeline({ timeline = [] }) {
  return (
    <ol className="flex flex-col">
      {timeline.map((step, i) => {
        const last = i === timeline.length - 1;
        const at = formatDateTime(step.at);
        return (
          <li key={step.status} className="flex gap-3">
            <div className="flex flex-col items-center">
              <div
                className={cn(
                  "grid h-7 w-7 shrink-0 place-items-center rounded-full",
                  step.done
                    ? "bg-action text-action-foreground"
                    : "bg-secondary text-muted-foreground"
                )}
              >
                {step.done ? (
                  <Check size={15} aria-hidden="true" />
                ) : (
                  <span className="h-2 w-2 rounded-full bg-current" aria-hidden="true" />
                )}
              </div>
              {!last && (
                <div
                  className={cn("min-h-[26px] w-0.5 flex-1", step.done ? "bg-action/50" : "bg-border")}
                  aria-hidden="true"
                />
              )}
            </div>
            <div className="pb-5 pt-0.5">
              <p
                className={cn(
                  "text-sm font-semibold",
                  step.done ? "text-foreground" : "text-muted-foreground"
                )}
              >
                {step.label}
              </p>
              {at && <p className="mt-0.5 text-2xs text-muted-foreground">{at}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}