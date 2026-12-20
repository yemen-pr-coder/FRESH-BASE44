import { Suspense, lazy, useState } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import { Bell, Menu, ShoppingBag, User } from "lucide-react";
import { BrandLogo } from "@/components/fresh/BrandLogo";
import { HeaderSearch } from "@/components/fresh/HeaderSearch";
import { useCart } from "@/lib/cartContext";
import { cn } from "@/lib/utils";

const LazyMobileMenu = lazy(() =>
  import("@/components/fresh/MobileMenu").then((m) => ({ default: m.MobileMenu })),
);

const NAV = [
  { to: "/", label: "الرئيسية" },
  { to: "/categories", label: "الفئات" },
  { to: "/how-to-shop", label: "طريقة التسوق" },
  { to: "/orders", label: "طلباتي" },
];

const iconButton =
  "relative grid h-11 w-11 place-items-center rounded-xl text-foreground transition-all duration-fast hover:bg-secondary/80 hover:text-primary active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-action";

export function AppHeader() {
  const { pathname } = useLocation();
  const { itemCount } = useCart();
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuMounted, setMenuMounted] = useState(false);

  const openMenu = () => {
    setMenuMounted(true);
    setMenuOpen(true);
  };

  return (
    <header className="sticky top-0 z-header border-b border-border/80 bg-background/95 pt-[env(safe-area-inset-top)]">
      <div className="mx-auto w-full max-w-wide px-3 sm:px-4 md:px-6">
        <div className="flex h-16 items-center gap-2 sm:gap-4 md:gap-8">
          <Link
            to="/"
            className="group flex shrink-0 items-center rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-action"
            aria-label="FRESH — الصفحة الرئيسية"
          >
            <BrandLogo size={38} showWordmark />
          </Link>

          <nav className="hidden items-center gap-6 md:flex" aria-label="التنقل الرئيسي">
            {NAV.map((item) => {
              const active =
                item.to === "/" ? pathname === "/" : pathname.startsWith(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative whitespace-nowrap py-1.5 text-sm font-semibold transition-colors duration-fast after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full after:bg-action after:transition-transform after:duration-base after:ease-standard",
                    active
                      ? "text-primary after:scale-x-100"
                      : "text-muted-foreground after:scale-x-0 hover:text-foreground hover:after:scale-x-100"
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

          <div className="ms-auto flex items-center gap-0.5 sm:gap-1 md:ms-0">
            <Link to="/notifications" aria-label="الإشعارات" className={iconButton}>
              <Bell size={20} aria-hidden="true" />
            </Link>
            <Link to="/cart" aria-label="سلة التسوق" className={iconButton}>
              <ShoppingBag size={20} aria-hidden="true" />
              {itemCount > 0 && (
                <span className="absolute -top-0.5 -end-0.5 grid h-5 min-w-[20px] place-items-center rounded-pill bg-accent px-1.5 text-2xs font-extrabold leading-none text-accent-foreground shadow-xs tabular-nums transition-transform duration-fast">
                  {itemCount}
                </span>
              )}
            </Link>
            <Link to="/profile" aria-label="حسابي" className={iconButton}>
              <User size={20} aria-hidden="true" />
            </Link>
            <button
              type="button"
              onClick={openMenu}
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

      {menuMounted && (
        <Suspense fallback={null}>
          <LazyMobileMenu open={menuOpen} onOpenChange={setMenuOpen} />
        </Suspense>
      )}
    </header>
  );
}