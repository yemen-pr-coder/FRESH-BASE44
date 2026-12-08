import { ChevronRight } from "lucide-react";

// Page title bar for the storefront sub-pages: back control, title, action slot.
export function SubHeader({ title, subtitle, action }) {
  return (
    <div className="flex items-center gap-2 pb-2 pt-3">
      <button
        type="button"
        onClick={() => window.history.back()}
        aria-label="رجوع"
        className="grid h-11 w-11 shrink-0 place-items-center rounded-pill text-foreground transition hover:bg-secondary active:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-action"
      >
        <ChevronRight size={22} aria-hidden="true" />
      </button>
      <div className="min-w-0 flex-1">
        <h1 className="truncate font-heading text-base font-bold md:text-lg">{title}</h1>
        {subtitle && <p className="truncate text-2xs text-muted-foreground">{subtitle}</p>}
      </div>
      {action ? <div className="flex shrink-0 justify-end">{action}</div> : <span className="w-11" />}
    </div>
  );
}