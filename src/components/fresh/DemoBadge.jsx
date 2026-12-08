export function DemoBadge({ label = "تجريبي" }) {
  return (
    <span className="inline-flex items-center gap-1 text-xs font-bold bg-accent/20 text-accent-foreground border border-accent/40 rounded-full px-2 py-0.5 select-none">
      {label}
    </span>
  );
}