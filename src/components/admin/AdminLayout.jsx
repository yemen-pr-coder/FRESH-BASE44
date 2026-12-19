import { useState } from "react";
import { Link, Outlet, useLocation } from "@tanstack/react-router";
import { LayoutDashboard, Package, Tags, ClipboardList, Megaphone, Boxes, Store, Menu, X, LogOut, Settings, ShieldCheck, Activity } from "lucide-react";
import { BrandLogo } from "@/components/fresh/BrandLogo";
import { useAuth } from "@/lib/AuthContext";
import { hasPermission, PERMISSIONS, ROLE_LABELS } from "@/lib/rbac";
import { cn } from "@/lib/utils";

const NAV = [
  { to: "/admin", icon: LayoutDashboard, label: "لوحة التحكم", exact: true },
  { to: "/admin/products", icon: Package, label: "المنتجات" },
  { to: "/admin/categories", icon: Tags, label: "الفئات" },
  { to: "/admin/orders", icon: ClipboardList, label: "الطلبات", permission: PERMISSIONS.ORDERS_VIEW },
  { to: "/admin/inventory", icon: Boxes, label: "المخزون" },
  { to: "/admin/promotions", icon: Megaphone, label: "العروض" },
  { to: "/admin/users", icon: ShieldCheck, label: "الصلاحيات", permission: PERMISSIONS.USERS_MANAGE },
  { to: "/admin/health", icon: Activity, label: "صحة النظام" },
  { to: "/settings", icon: Settings, label: "الإعدادات" },
];

function NavLinks({ onNavigate, user }) {
  const { pathname } = useLocation();
  const visibleNav = NAV.filter((item) => !item.permission || hasPermission(user, item.permission));
  return (
    <nav className="flex flex-col gap-1 p-3">
      {visibleNav.map((item) => {
        const active = item.exact ? pathname === item.to : pathname.startsWith(item.to);
        const Icon = item.icon;
        return (
          <Link
            key={item.to}
            to={item.to}
            onClick={onNavigate}
            className={cn(
              "flex items-center gap-3 rounded-xl px-3 h-11 text-sm font-semibold transition min-h-[44px] select-none",
              active ? "bg-primary text-primary-foreground" : "text-foreground hover:bg-muted"
            )}
          >
            <Icon size={18} />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

function Brand({ role }) {
  const roleLabel = role ? ROLE_LABELS[role] || role : "لوحة الإدارة";
  return (
    <div className="flex items-center gap-2.5 px-5 h-16 border-b border-border">
      <BrandLogo size={36} />
      <div className="leading-tight">
        <p className="font-heading font-extrabold text-primary">FRESH</p>
        <p className="text-[11px] text-muted-foreground">{roleLabel}</p>
      </div>
    </div>
  );
}

export function AdminLayout() {
  const [open, setOpen] = useState(false);
  const { user, logout } = useAuth();

  const handleLogout = () => {
    logout();
  };

  return (
    <div className="min-h-screen bg-background" dir="rtl">
      {/* Desktop sidebar */}
      <aside className="hidden md:flex flex-col fixed inset-y-0 end-0 w-64 bg-card border-s border-border z-drawer">
        <Brand role={user?.role} />
        <NavLinks user={user} />
        <div className="mt-auto p-3 border-t border-border space-y-1">
          <Link
            to="/"
            className="flex items-center gap-3 rounded-xl px-3 h-11 text-sm font-semibold text-foreground hover:bg-muted transition min-h-[44px]"
          >
            <Store size={18} /> المتجر
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-3 rounded-xl px-3 h-11 text-sm font-semibold text-destructive hover:bg-destructive/10 transition min-h-[44px]"
          >
            <LogOut size={18} /> تسجيل الخروج
          </button>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="md:hidden sticky top-0 z-header bg-card border-b border-border flex items-center justify-between h-14 px-4">
        <div className="flex items-center gap-2">
          <BrandLogo size={30} />
          <span className="font-heading font-extrabold text-primary">FRESH إدارة</span>
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="فتح القائمة"
          className="p-2 min-h-[44px] min-w-[44px] grid place-items-center"
        >
          <Menu size={22} />
        </button>
      </header>

      {/* Mobile drawer */}
      {open && (
        <div className="md:hidden fixed inset-0 z-modal">
          <div className="absolute inset-0 bg-background/60" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 end-0 w-72 bg-card border-s border-border flex flex-col">
            <div className="flex items-center justify-between">
              <Brand role={user?.role} />
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="إغلاق القائمة"
                className="p-2 m-2 min-h-[44px] min-w-[44px] grid place-items-center"
              >
                <X size={22} />
              </button>
            </div>
            <NavLinks user={user} onNavigate={() => setOpen(false)} />
            <div className="mt-auto p-3 border-t border-border space-y-1">
              <Link
                to="/"
                onClick={() => setOpen(false)}
                className="flex items-center gap-3 rounded-xl px-3 h-11 text-sm font-semibold text-foreground hover:bg-muted transition"
              >
                <Store size={18} /> المتجر
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center gap-3 rounded-xl px-3 h-11 text-sm font-semibold text-destructive hover:bg-destructive/10 transition"
              >
                <LogOut size={18} /> تسجيل الخروج
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Content */}
      <main className="md:me-64 min-h-screen">
        <div className="max-w-5xl mx-auto p-4 md:p-8">
          <Outlet />
        </div>
      </main>
    </div>
  );
}