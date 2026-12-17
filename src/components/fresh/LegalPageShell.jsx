import { Link } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";

/**
 * Clean editorial shell for legal, policy, and informational storefront pages.
 */
export function LegalPageShell({ title, subtitle, updatedAt = "ديسمبر 2026", children }) {
  return (
    <article className="mx-auto max-w-3xl py-6 md:py-10">
      <nav aria-label="مسار التنقل" className="mb-4 flex items-center gap-1.5 text-xs text-muted-foreground">
        <Link to="/" className="hover:text-primary">
          الرئيسية
        </Link>
        <ChevronLeft size={14} aria-hidden="true" />
        <span className="font-semibold text-foreground">{title}</span>
      </nav>

      <header className="border-b border-border pb-5">
        <h1 className="font-heading text-2xl font-extrabold tracking-tight text-foreground md:text-3xl">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground md:text-base">
            {subtitle}
          </p>
        )}
        <p className="mt-2 text-xs text-muted-foreground">آخر تحديث: {updatedAt}</p>
      </header>

      <div className="mt-6 space-y-6 text-sm leading-7 text-foreground/90 md:text-base md:leading-8">
        {children}
      </div>

      <div className="mt-10 flex flex-wrap items-center gap-3 border-t border-border pt-6">
        <Link
          to="/categories"
          className="inline-flex h-10 items-center justify-center rounded-xl bg-action px-5 text-sm font-bold text-action-foreground transition hover:bg-action-hover"
        >
          تصفح المنتجات الطازجة
        </Link>
        <Link
          to="/contact"
          className="inline-flex h-10 items-center justify-center rounded-xl border border-border px-5 text-sm font-semibold text-foreground transition hover:bg-secondary"
        >
          تواصل مع خدمة العملاء
        </Link>
      </div>
    </article>
  );
}
