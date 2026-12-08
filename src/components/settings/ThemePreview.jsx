// Live preview of the currently selected appearance. Every color is a design
// token, so the preview reflects the theme that is actually applied.
export function ThemePreview() {
  return (
    <div
      className="mt-3 rounded-xl border border-border overflow-hidden bg-background p-3"
      aria-label="معاينة المظهر"
    >
      <div className="flex items-center gap-2">
        <div className="w-8 h-8 rounded-lg bg-primary grid place-items-center text-primary-foreground text-xs font-extrabold">
          F
        </div>
        <div className="flex-1">
          <div className="h-2 w-20 rounded-full bg-foreground/80" />
          <div className="h-2 w-28 rounded-full bg-muted-foreground/50 mt-1.5" />
        </div>
        <span className="px-2 py-1 rounded-full bg-accent text-accent-foreground text-[10px] font-bold">
          عرض
        </span>
      </div>
      <div className="mt-3 rounded-lg bg-card border border-border p-2">
        <div className="h-2 w-16 rounded-full bg-foreground/70" />
        <div className="mt-2 h-6 rounded-md bg-action" />
      </div>
    </div>
  );
}