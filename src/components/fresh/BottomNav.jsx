import { useEffect, useRef } from "react";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { Home, LayoutGrid, Heart, ShoppingBag, User } from "lucide-react";
import { useCart } from "@/lib/cartContext";
import { cn } from "@/lib/utils";

const TABS = [
  { to: "/", icon: Home, label: "الرئيسية", match: (p) => p === "/" },
  { to: "/categories", icon: LayoutGrid, label: "الفئات", match: (p) => p.startsWith("/categor") },
  { to: "/favorites", icon: Heart, label: "المفضلة", match: (p) => p.startsWith("/favorites") },
  { to: "/cart", icon: ShoppingBag, label: "السلة", match: (p) => p.startsWith("/cart") },
  {
    to: "/profile",
    icon: User,
    label: "حسابي",
    match: (p) => p.startsWith("/profile") || p.startsWith("/orders") || p.startsWith("/settings"),
  },
];

// Mobile bottom navigation. Hidden on desktop, where the header nav takes over.
export function BottomNav() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { itemCount } = useCart();
  const tabStacks = useRef({});

  // Record the latest path visited under each tab for stack restoration.
  useEffect(() => {
    const tab = TABS.find((t) => t.match(pathname));
    if (tab) tabStacks.current[tab.to] = pathname;
  }, [pathname]);

  const handleTabClick = (tab, event) => {
    const isActive = tab.match(pathname);
    if (isActive) {
      // Re-selecting the active tab: return to the tab root.
      if (pathname !== tab.to) {
        event.preventDefault();
        navigate({ to: tab.to, replace: true });
      } else {
        event.preventDefault();
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    } else {
      // Switching tabs: restore that tab's last path if we have one.
      const last = tabStacks.current[tab.to];
      if (last) {
        event.preventDefault();
        navigate({ to: last });
      }
    }
  };

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-nav border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      aria-label="التنقل السفلي"
    >
      <div className="mx-auto flex max-w-app items-stretch justify-around px-1">
        {TABS.map((tab) => {
          const active = tab.match(pathname);
          const Icon = tab.icon;
          return (
            <Link
              key={tab.to}
              to={tab.to}
              onClick={(event) => handleTabClick(tab, event)}
              aria-label={tab.label}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-[56px] flex-1 select-none flex-col items-center justify-center gap-0.5 px-2 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-action",
                active ? "text-action" : "text-muted-foreground"
              )}
            >
              <span
                className={cn(
                  "grid h-7 w-12 place-items-center rounded-pill transition-colors",
                  active && "bg-action/10"
                )}
              >
                <span className="relative">
                  <Icon size={21} aria-hidden="true" />
                  {tab.to === "/cart" && itemCount > 0 && (
                    <span className="absolute -top-1.5 -end-2 grid h-4 min-w-[16px] place-items-center rounded-pill bg-accent px-1 text-2xs font-bold leading-none text-accent-foreground">
                      {itemCount}
                    </span>
                  )}
                </span>
              </span>
              <span className="text-2xs font-semibold">{tab.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}