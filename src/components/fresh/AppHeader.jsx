import { useState } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import { Bell, Leaf, Menu, ShoppingBag, User } from "lucide-react";
import { HeaderSearch } from "@/components/fresh/HeaderSearch";
import { MobileMenu } from "@/components/fresh/MobileMenu";
import { useCart } from "@/lib/cartContext";
import { cn } from "@/lib/utils";

const NAV = [
  { to: "/", label: "الرئيسية" },
  { to: "/categories", label: "الفئات" },
  { to: "/favorites", label: "المفضلة" },
  { to: "/orders", label: "طلباتي" },
];

const iconButton =
  "relative grid h-11 w-11 place-items-center rounded-pill text-foreground transition hover:bg-secondary active:opacity-70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-action";

export function AppHeader() {
  const { pathname } = useLocation();
  const { itemCount } = useCart();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-header border-b border-border/70 bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
      <div className="mx-auto w-full max-w-wide px-4 md:px-6">
        <div className="flex h-16 items-center gap-3">
          <Link
            to="/"
            className="flex shrink-0 items-center gap-2 rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-action"
            aria-label="FRESH — الصفحة الرئيسية"
          >
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand text-brand-foreground">
              <Leaf size={20} aria-hidden="true" />
            </span>
            <span className="leading-none">
              <span className="block font-heading text-lg font-extrabold tracking-tight text-primary">
                FRESH
              </span>
              <span className="mt-0.5 block text-2xs font-medium text-muted-foreground">
                طازج يومياً
              </span>
            </span>
          </Link>

          <nav className="ms-4 hidden items-center gap-1 md:flex" aria-label="التنقل الرئيسي">
            {NAV.map((item) => {
              const active =
                item.to === "/" ? pathname === "/" : pathname.startsWith(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "rounded-pill px-3 py-2 text-sm font-semibold transition-colors",
                    active
                      ? "bg-secondary text-foreground"
                      : "text-muted-foreground hover:bg-secondary/70 hover:text-foreground"
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="ms-auto hidden w-full max-w-xs md:block">
            <HeaderSearch />
          </div>

          <div className="ms-auto flex items-center gap-0.5 md:ms-2">
            <Link to="/notifications" aria-label="الإشعارات" className={iconButton}>
              <Bell size={20} aria-hidden="true" />
            </Link>
            <Link to="/cart" aria-label="سلة التسوق" className={iconButton}>
              <ShoppingBag size={20} aria-hidden="true" />
              {itemCount > 0 && (
                <span className="absolute -top-0.5 -end-0.5 grid h-4 min-w-[16px] place-items-center rounded-pill bg-accent px-1 text-2xs font-bold leading-none text-accent-foreground">
                  {itemCount}
                </span>
              )}
            </Link>
            <Link to="/profile" aria-label="حسابي" className={iconButton}>
              <User size={20} aria-hidden="true" />
            </Link>
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="القائمة"
              className={cn(iconButton, "md:hidden")}
            >
              <Menu size={20} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="pb-3 md:hidden">
          <HeaderSearch compact />
        </div>
      </div>

      <MobileMenu open={menuOpen} onOpenChange={setMenuOpen} />
    </header>
  );
}