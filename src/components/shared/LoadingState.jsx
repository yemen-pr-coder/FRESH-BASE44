import { cn } from "@/lib/utils";

// Inline loading state. Pure CSS spinner — no animation library, no JS timer.
export function LoadingState({ label = "جارٍ التحميل…", className }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex flex-col items-center justify-center gap-3 py-16 px-6 text-center",
        className
      )}
    >
      <span
        aria-hidden="true"
        className="h-8 w-8 rounded-pill border-2 border-border border-t-action animate-spin"
      />
      <p className="text-sm text-muted-foreground">{label}</p>
    </div>
  );
}