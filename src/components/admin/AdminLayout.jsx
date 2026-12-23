import { useMemo, useState } from "react";
import { Link, Outlet, useLocation } from "@tanstack/react-router";
import {
  LayoutDashboard,
  Package,
  Tags,
  ClipboardList,
  Users,
  Boxes,
  Megaphone,
  BarChart3,
  ShieldCheck,
  History,
  Activity,
  DatabaseBackup,
  FileSpreadsheet,
  Settings,
  Store,
  Menu,
  LogOut,
} from "lucide-react";
import { BrandLogo } from "@/components/fresh/BrandLogo";
import { MobileMenu } from "@/components/admin/AdminMobileMenu";
import { useAuth } from "@/lib/AuthContext";
import { hasPermission, PERMISSIONS, ROLE_LABELS } from "@/lib/rbac";
import { cn } from "@/lib/utils";

const NAV = [
  { to: "/admin", icon: LayoutDashboard, label: "لوحة التحكم", exact: true },
  { to: "/admin/orders", icon: ClipboardList, label: "الطلبات", permission: PERMISSIONS.ORDERS_VIEW },
  { to: "/admin/customers", icon: Users, label: "العملاء", permission: PERMISSIONS.ORDERS_VIEW },
  { to: "/admin/products", icon: Package, label: "المنتجات" },
  { to: "/admin/categories", icon: Tags, label: "الفئات" },
  { to: "/admin/inventory", icon: Boxes, label: "المخزون" },
  { to: "/admin/promotions", icon: Megaphone, label: "العروض" },
  { to: "/admin/reports", icon: BarChart3, label: "التقارير", permission: PERMISSIONS.ORDERS_VIEW },
  { to: "/admin/users", icon: ShieldCheck, label: "الصلاحيات", permission: PERMISSIONS.USERS_MANAGE },
  { to: "/admin/audit-logs", icon: History, label: "سجل النشاط", permission: PERMISSIONS.SETTINGS_EDIT },
  { to: "/admin/health", icon: Activity, label: "صحة النظام" },
  { to: "/admin/backup", icon: DatabaseBackup, label: "النسخ الاحتياطي", permission: PERMISSIONS.SETTINGS_EDIT },
  { to: "/admin/import-export", icon: FileSpreadsheet, label: "استيراد وتصدير", permission: PERMISSIONS.PRODUCTS_EDIT },
  { to: "/admin/settings", icon: Settings, label: "الإعدادات", permission: PERMISSIONS.SETTINGS_EDIT },
];

function Brand({ role }) {
  const roleLabel = role ? ROLE_LABELS[role] || role : "لوحة الإدارة";
  return (
    <div className="flex items-center gap-2.5 px-5 h-16 border-b border-border shrink-0">
      <BrandLogo size={36} />
      <div className="leading-tight min-w-0">
        <p className="font-heading font-extrabold text-primary">FRESH</p>
        <p className="text-[11px] text-muted-foreground truncate">{roleLabel}</p>
      </div>
    </div>
  );
}

export function AdminLayout() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const { user, logout } = useAuth();

  const visibleNav = useMemo(
    () => NAV.filter((item) => !item.permission || hasPermission(user, item.permission)),
    [user],
  );

  const handleLogout = () => {
    logout();
  };

  return (
    <div className="min-h-screen bg-background text-base" dir="rtl">
      {/* Desktop fixed sidebar (240px) */}
      <aside className="hidden lg:flex flex-col fixed inset-y-0 start-0 w-60 bg-card border-e border-border z-drawer">
        <Brand role={user?.role} />
        <nav className="flex-1 overflow-y-auto flex flex-col gap-1 p-3" aria-label="قائمة الإدارة">
          {visibleNav.map((item) => {
            const active = item.exact ? pathname === item.to : pathname.startsWith(item.to);
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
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
        <div className="p-3 border-t border-border space-y-1 shrink-0">
          <Link
            to="/"
            className="flex items-center gap-3 rounded-xl px-3 min-h-[44px] text-sm font-semibold text-foreground hover:bg-muted transition"
          >
            <Store size={18} /> المتجر
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-3 rounded-xl px-3 min-h-[44px] text-sm font-semibold text-destructive hover:bg-destructive/10 transition"
          >
            <LogOut size={18} /> تسجيل الخروج
          </button>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="lg:hidden sticky top-0 z-header bg-card border-b border-border flex items-center justify-between h-14 px-4">
        <div className="flex items-center gap-2">
          <BrandLogo size={30} />
          <span className="font-heading font-extrabold text-primary text-base">FRESH إدارة</span>
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="فتح القائمة"
          aria-expanded={open}
          className="rounded-xl border border-border bg-background hover:bg-muted transition min-h-[44px] min-w-[44px] grid place-items-center"
        >
          <Menu size={22} />
        </button>
      </header>

      <MobileMenu
        open={open}
        onOpenChange={setOpen}
        navItems={visibleNav}
        pathname={pathname}
        user={user}
        onLogout={handleLogout}
      />

      {/* Main content */}
      <main className="lg:ms-60 min-h-screen">
        <div className="max-w-6xl mx-auto p-4 md:p-6 lg:p-8 text-base">
          <Outlet />
        </div>
      </main>
    </div>
  );
}