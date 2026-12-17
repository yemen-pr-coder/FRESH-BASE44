import { useState } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import { Bell, Menu, ShoppingBag, User } from "lucide-react";
import { BrandLogo } from "@/components/fresh/BrandLogo";
import { HeaderSearch } from "@/components/fresh/HeaderSearch";
import { MobileMenu } from "@/components/fresh/MobileMenu";
import { useCart } from "@/lib/cartContext";
import { cn } from "@/lib/utils";

const NAV = [
  { to: "/", label: "الرئيسية" },
  { to: "/categories", label: "الفئات" },
  { to: "/how-to-shop", label: "طريقة التسوق" },
  { to: "/orders", label: "طلباتي" },
];

const iconButton =
  "relative grid h-11 w-11 place-items-center rounded-xl text-foreground transition hover:bg-secondary active:opacity-70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-action";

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
            className="flex shrink-0 items-center gap-2.5 rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-action"
            aria-label="FRESH — الصفحة الرئيسية"
          >
            <BrandLogo size={38} />
            <span className="font-heading text-lg font-extrabold tracking-tight text-primary whitespace-nowrap">
              FRESH
            </span>
          </Link>

          <nav className="ms-6 hidden items-center gap-5 md:flex" aria-label="التنقل الرئيسي">
            {NAV.map((item) => {
              const active =
                item.to === "/" ? pathname === "/" : pathname.startsWith(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "whitespace-nowrap border-b-2 py-1 text-sm font-semibold transition-colors",
                    active
                      ? "border-primary text-primary"
                      : "border-transparent text-muted-foreground hover:border-border hover:text-foreground"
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