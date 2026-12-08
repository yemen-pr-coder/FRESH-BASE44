import { Link } from "@tanstack/react-router";

export function CategoryChip({ category }) {
  return (
    <Link
      to={`/category/${category.slug}`}
      className="flex flex-col items-center gap-2 shrink-0 w-20 active:opacity-70 transition select-none min-h-[44px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-action"
    >
      <div className="w-16 h-16 rounded-full bg-card border border-border grid place-items-center overflow-hidden text-3xl shadow-sm">
        {category.emoji}
      </div>
      <span className="text-xs font-semibold text-foreground">{category.name}</span>
    </Link>
  );
}