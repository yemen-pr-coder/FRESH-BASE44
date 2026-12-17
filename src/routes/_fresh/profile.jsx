import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  User,
  Package,
  Heart,
  MapPin,
  Bell,
  LogOut,
  HelpCircle,
  ChevronLeft,
  Trash2,
  LayoutDashboard,
  Settings,
} from "lucide-react";
import { useDemoAuth } from "@/lib/demoAuthContext";
import { useAuth } from "@/lib/AuthContext";
import { DEMO_ADDRESSES } from "@/lib/demoData";
import { SubHeader } from "@/components/fresh/SubHeader";
import { DemoBadge } from "@/components/fresh/DemoBadge";
import {
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from "@/components/ui/alert-dialog";

export const Route = createFileRoute("/_fresh/profile")({
  ssr: false,
  head: () => ({ meta: [{ title: "FRESH — حسابي" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: ProfileScreen,
});

function ProfileScreen() {
  const { user, isSignedIn, signOut } = useDemoAuth();
  const { user: realUser } = useAuth();
  const navigate = useNavigate();
  const isAdmin = realUser?.role === "admin";

  const deleteAccount = () => {
    [
      "fresh_demo_user_v1",
      "fresh_cart_v1",
      "fresh_cart_v2",
      "fresh_favorites_v1",
      "fresh_orders_v1",
    ].forEach((k) => localStorage.removeItem(k));
    window.location.assign("/welcome");
  };

  const menu = [
    { to: "/orders", icon: Package, label: "طلباتي" },
    { to: "/favorites", icon: Heart, label: "المفضلة" },
    { to: "/notifications", icon: Bell, label: "الإشعارات" },
    { to: "/settings", icon: Settings, label: "الإعدادات" },
  ];

  return (
    <div>
      <SubHeader title="حسابي" />
      <div className="px-4 pt-2 space-y-4">
        <div className="bg-primary text-primary-foreground rounded-2xl p-5 flex items-center gap-4">
          <div className="w-14 h-14 rounded-full bg-white/15 grid place-items-center">
            <User size={28} />
          </div>
          <div className="flex-1">
            {isSignedIn ? (
              <>
                <p className="font-bold">{user.name}</p>
                <p className="text-xs opacity-90">{user.email}</p>
              </>
            ) : (
              <>
                <p className="font-bold">زائر</p>
                <p className="text-xs opacity-90">سجل دخولك لإدارة حسابك</p>
              </>
            )}
          </div>
          <DemoBadge />
        </div>

        {!isSignedIn && (
          <div className="grid grid-cols-2 gap-3">
            <Link
              to="/login"
              className="bg-action text-action-foreground rounded-2xl h-11 leading-[2.75rem] text-center font-bold"
            >
              تسجيل الدخول
            </Link>
            <Link
              to="/register"
              className="border border-border rounded-2xl h-11 leading-[2.75rem] text-center font-bold"
            >
              إنشاء حساب
            </Link>
          </div>
        )}

        {isAdmin && (
          <Link
            to="/admin"
            className="bg-primary text-primary-foreground rounded-2xl p-4 flex items-center gap-3 active:scale-[0.99] transition"
          >
            <LayoutDashboard size={20} className="text-accent" />
            <div className="flex-1">
              <p className="font-bold text-sm">لوحة الإدارة</p>
              <p className="text-xs opacity-90">إدارة المنتجات والطلبات والعروض</p>
            </div>
            <ChevronLeft size={18} />
          </Link>
        )}

        <div className="bg-card border border-border rounded-2xl divide-y divide-border">
          {menu.map((it) => {
            const Icon = it.icon;
            return (
              <Link key={it.to} to={it.to} className="flex items-center gap-3 p-4">
                <Icon size={20} className="text-action" />
                <span className="flex-1 font-medium text-sm">{it.label}</span>
                <ChevronLeft size={18} className="text-muted-foreground" />
              </Link>
            );
          })}
        </div>

        <div className="bg-card border border-border rounded-2xl p-4">
          <p className="font-bold text-sm mb-3">العناوين المحفوظة</p>
          <div className="space-y-3">
            {DEMO_ADDRESSES.map((a) => (
              <div key={a.id} className="flex items-start gap-2">
                <MapPin size={18} className="text-action mt-0.5" />
                <div>
                  <p className="text-sm font-semibold">{a.label}</p>
                  <p className="text-xs text-muted-foreground">
                    {a.details}، {a.city}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <Link
          to="/notifications"
          className="bg-card border border-border rounded-2xl p-4 flex items-center gap-3"
        >
          <HelpCircle size={20} className="text-action" />
          <div className="flex-1">
            <p className="font-medium text-sm">الدعم والمساعدة</p>
            <p className="text-xs text-muted-foreground">تواصل معنا عبر الدردشة أو الهاتف</p>
          </div>
          <ChevronLeft size={18} className="text-muted-foreground" />
        </Link>

        {isSignedIn && (
          <button
            type="button"
            onClick={() => {
              signOut();
              navigate({ to: "/" });
            }}
            className="w-full border border-destructive/30 text-destructive rounded-2xl h-12 font-bold flex items-center justify-center gap-2 select-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-action"
          >
            <LogOut size={18} /> تسجيل الخروج
          </button>
        )}

        {isSignedIn && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <button
                type="button"
                className="w-full border border-destructive/30 text-destructive rounded-2xl h-12 font-bold flex items-center justify-center gap-2 select-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-action"
              >
                <Trash2 size={18} /> حذف الحساب
              </button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>حذف الحساب</AlertDialogTitle>
                <AlertDialogDescription>
                  سيتم حذف جميع بياناتك المحلية نهائياً: سجل الطلبات، المفضلة، والعناوين
                  المحفوظة. لا يمكن التراجع عن هذا الإجراء.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>إلغاء</AlertDialogCancel>
                <AlertDialogAction onClick={deleteAccount}>تأكيد الحذف</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}

        <p className="text-center text-xs text-muted-foreground pb-2">
          FRESH · الإصدار التجريبي ١٫٠
        </p>
      </div>
    </div>
  );
}