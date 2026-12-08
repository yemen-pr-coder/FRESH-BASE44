import { Link } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";

export function SectionHeader({ title, subtitle, to, linkLabel = "عرض الكل" }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 className="font-heading text-lg font-bold tracking-tight md:text-xl">{title}</h2>
        {subtitle && <p className="mt-0.5 text-2xs text-muted-foreground">{subtitle}</p>}
      </div>
      {to && (
        <Link
          to={to}
          className="flex min-h-[36px] shrink-0 items-center gap-0.5 rounded-pill px-1 text-xs font-semibold text-action transition hover:opacity-80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-action"
        >
          {linkLabel}
          <ChevronLeft size={15} aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}