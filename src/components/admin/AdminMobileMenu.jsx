import { useEffect } from "react";
import { Link } from "@tanstack/react-router";
import { Store, LogOut } from "lucide-react";
import { BrandLogo } from "@/components/fresh/BrandLogo";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ROLE_LABELS } from "@/lib/rbac";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { cn } from "@/lib/utils";

export function MobileMenu({ open, onOpenChange, navItems, pathname, user, onLogout }) {
  const isDesktop = useMediaQuery("(min-width: 1024px)", false);

  useEffect(() => {
    if (isDesktop && open) {
      onOpenChange(false);
    }
  }, [isDesktop, open, onOpenChange]);

  const roleLabel = user?.role ? ROLE_LABELS[user.role] || user.role : "لوحة الإدارة";

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-72 max-w-[85vw] p-0 flex flex-col bg-card" dir="rtl">
        <SheetHeader className="px-5 h-16 border-b border-border flex flex-row items-center gap-2.5 space-y-0 text-start">
          <BrandLogo size={34} />
          <div className="leading-tight">
            <SheetTitle className="font-heading font-extrabold text-primary text-base">
              FRESH
            </SheetTitle>
            <p className="text-[11px] text-muted-foreground">{roleLabel}</p>
          </div>
        </SheetHeader>

        <nav className="flex-1 overflow-y-auto flex flex-col gap-1 p-3" aria-label="قائمة الإدارة">
          {navItems.map((item) => {
            const active = item.exact ? pathname === item.to : pathname.startsWith(item.to);
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => onOpenChange(false)}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-3 min-h-[44px] text-sm font-semibold transition select-none",
                  active ? "bg-primary text-primary-foreground" : "text-foreground hover:bg-muted",
                )}
              >
                <Icon size={18} className="shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-border space-y-1">
          <Link
            to="/"
            onClick={() => onOpenChange(false)}
            className="flex items-center gap-3 rounded-xl px-3 min-h-[44px] text-sm font-semibold text-foreground hover:bg-muted transition"
          >
            <Store size={18} /> عرض المتجر
          </Link>
          <button
            type="button"
            onClick={() => {
              onOpenChange(false);
              onLogout();
            }}
            className="w-full flex items-center gap-3 rounded-xl px-3 min-h-[44px] text-sm font-semibold text-destructive hover:bg-destructive/10 transition"
          >
            <LogOut size={18} /> تسجيل الخروج
          </button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
