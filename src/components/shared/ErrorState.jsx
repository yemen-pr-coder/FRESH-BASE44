import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// Recoverable failure state. `onRetry` renders a retry action; without it the
// message stands alone so the component also works for a plain error notice.
export function ErrorState({
  title = "تعذّر تحميل المحتوى",
  message,
  onRetry,
  retryLabel = "إعادة المحاولة",
  className,
}) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center text-center py-16 px-6 gap-3",
        className
      )}
    >
      <div className="w-16 h-16 rounded-pill bg-destructive-soft grid place-items-center text-destructive">
        <AlertTriangle size={28} aria-hidden="true" />
      </div>
      <h3 className="text-h3 font-heading">{title}</h3>
      {message && (
        <p className="text-sm text-muted-foreground max-w-xs text-pretty">{message}</p>
      )}
      {onRetry && (
        <Button variant="outline" onClick={onRetry}>
          {retryLabel}
        </Button>
      )}
    </div>
  );
}