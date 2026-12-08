import { cn } from "@/lib/utils";

// Canonical empty state. Storefront pages import it through
// @/components/fresh/EmptyState, which re-exports this component.
export function EmptyState({ icon: Icon, title, message, action, className }) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center py-16 px-6 gap-3",
        className
      )}
    >
      <div className="w-20 h-20 rounded-pill bg-secondary grid place-items-center text-primary">
        {Icon && <Icon size={36} aria-hidden="true" />}
      </div>
      <h3 className="text-h3 font-heading">{title}</h3>
      {message && (
        <p className="text-sm text-muted-foreground max-w-xs text-pretty">{message}</p>
      )}
      {action}
    </div>
  );
}