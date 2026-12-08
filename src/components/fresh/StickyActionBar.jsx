import { cn } from "@/lib/utils";

// Sticky bottom action bar for the storefront. It sits above the mobile bottom
// navigation and aligns to the page container on desktop.
export function StickyActionBar({ children, className }) {
  return (
    <div
      className={cn(
        "fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom))] z-nav border-t border-border bg-card/95 backdrop-blur md:bottom-0",
        className
      )}
    >
      <div className="mx-auto w-full max-w-wide px-4 py-3 md:px-6">{children}</div>
    </div>
  );
}