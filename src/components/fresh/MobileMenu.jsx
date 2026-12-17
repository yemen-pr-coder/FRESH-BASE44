import { Link } from "@tanstack/react-router";
import {
  Home,
  LayoutGrid,
  Heart,
  Package,
  Bell,
  Settings,
  User,
  ChevronLeft,
} from "lucide-react";
import { BrandLogo } from "@/components/fresh/BrandLogo";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

const LINKS = [
  { to: "/", icon: Home, label: "الرئيسية" },
  { to: "/categories", icon: LayoutGrid, label: "الفئات" },
  { to: "/favorites", icon: Heart, label: "المفضلة" },
  { to: "/orders", icon: Package, label: "طلباتي" },
  { to: "/notifications", icon: Bell, label: "الإشعارات" },
  { to: "/profile", icon: User, label: "حسابي" },
  { to: "/settings", icon: Settings, label: "الإعدادات" },
];

// Mobile navigation drawer. Every entry is an existing route.
export function MobileMenu({ open, onOpenChange }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-[86vw] max-w-xs p-0">
        <SheetHeader className="border-b border-border p-4">
          <SheetTitle className="flex items-center text-start">
            <BrandLogo size={34} showWordmark />
          </SheetTitle>
        </SheetHeader>

        <nav className="flex flex-col gap-0.5 p-2">
          {LINKS.map((link) => {
            const Icon = link.icon;
            return (
              <Link
                key={link.to}
                to={link.to}
                onClick={() => onOpenChange(false)}
                activeProps={{ className: "bg-secondary text-foreground" }}
                className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium text-muted-foreground transition hover:bg-secondary hover:text-foreground"
              >
                <Icon size={18} className="text-action" aria-hidden="true" />
                <span className="flex-1">{link.label}</span>
                <ChevronLeft size={16} className="opacity-50" aria-hidden="true" />
              </Link>
            );
          })}
        </nav>
      </SheetContent>
    </Sheet>
  );
}