import { createFileRoute, Link } from "@tanstack/react-router";
import {
  User,
  Package,
  Heart,
  MapPin,
  Bell,
  LogOut,
  HelpCircle,
  ChevronLeft,
  RotateCcw,
  LayoutDashboard,
  Settings,
} from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import { useCheckout } from "@/lib/checkoutContext";
import { canAccessAdmin, ROLE_LABELS } from "@/lib/rbac";
import { SubHeader } from "@/components/fresh/SubHeader";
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
  const { user, isAuthenticated, isLoadingAuth, logout } = useAuth();
  const { guestAddress } = useCheckout();
  const showAdminDashboard = canAccessAdmin(user);

  const hasSavedAddress = Boolean(
    guestAddress?.recipientName?.trim() ||
      guestAddress?.district?.trim() ||
      guestAddress?.details?.trim(),
  );

  const resetLocalPreferences = () => {
    [
      "fresh_demo_user_v1",
      "fresh_cart_v1",
      "fresh_cart_v2",
      "fresh_favorites_v1",
      "fresh_orders_v1",
      "fresh_tracked_orders_v1",
      "fresh_guest_checkout_v1",
    ].forEach((k) => localStorage.removeItem(k));
    window.location.assign("/profile");
  };

  const menu = [
    { to: "/orders", icon: Package, label: "طلباتي" },
    { to: "/favorites", icon: Heart, label: "المفضلة" },
    { to: "/notifications", icon: Bell, label: "الإشعارات والدعم" },
    { to: "/settings", icon: Settings, label: "الإعدادات" },
  ];

  const displayName =
    user?.name || (user?.email ? user.email.split("@")[0] : "");

  return (
    <div>
      <SubHeader title="حسابي" />
      <div className="px-4 pt-2 pb-6 space-y-4">
        <div className="bg-primary text-primary-foreground rounded-2xl p-5 flex items-center gap-4">
          <div className="w-14 h-14 rounded-full bg-white/15 grid place-items-center shrink-0">
            <User size={28} aria-hidden="true" />
          </div>
          <div className="flex-1 min-w-0">
            {isLoadingAuth ? (
              <div className="space-y-2" aria-busy="true">
                <div className="h-4 w-28 rounded bg-white/20 animate-pulse" />
                <div className="h-3 w-40 rounded bg-white/15 animate-pulse" />
              </div>
            ) : isAuthenticated ? (
              <>
                <p className="font-bold truncate">{displayName}</p>
                <p className="text-xs opacity-90 truncate" dir="ltr">
                  {user.email}
                </p>
                {user.role && user.role !== "customer" && (
                  <p className="text-2xs opacity-80 mt-0.5">
                    {ROLE_LABELS[user.role] || user.role}
                  </p>
                )}
              </>
            ) : (
              <>
                <p className="font-bold">زائر</p>
                <p className="text-xs opacity-90">سجّل دخولك لمتابعة طلباتك أو تسوّق كضيف</p>
              </>
            )}
          </div>
        </div>

        {!isLoadingAuth && !isAuthenticated && (
          <div className="grid grid-cols-2 gap-3">
            <Link
              to="/login"
              search={{ returnTo: "/profile" }}
              className="bg-action text-action-foreground rounded-2xl h-11 leading-[2.75rem] text-center font-bold"
            >
              تسجيل الدخول
            </Link>
            <Link
              to="/register"
              search={{ returnTo: "/profile" }}
              className="border border-border rounded-2xl h-11 leading-[2.75rem] text-center font-bold"
            >
              إنشاء حساب
            </Link>
          </div>
        )}

        {showAdminDashboard && (
          <Link
            to="/admin"
            className="bg-primary text-primary-foreground rounded-2xl p-4 flex items-center gap-3 active:scale-[0.99] transition"
          >
            <LayoutDashboard size={20} className="text-accent shrink-0" aria-hidden="true" />
            <div className="flex-1">
              <p className="font-bold text-sm">لوحة الإدارة</p>
              <p className="text-xs opacity-90">إدارة المنتجات والطلبات والعروض</p>
            </div>
            <ChevronLeft size={18} aria-hidden="true" />
          </Link>
        )}

        <div className="bg-card border border-border rounded-2xl divide-y divide-border">
          {menu.map((it) => {
            const Icon = it.icon;
            return (
              <Link key={it.to} to={it.to} className="flex items-center gap-3 p-4">
                <Icon size={20} className="text-action shrink-0" aria-hidden="true" />
                <span className="flex-1 font-medium text-sm">{it.label}</span>
                <ChevronLeft size={18} className="text-muted-foreground" aria-hidden="true" />
              </Link>
            );
          })}
        </div>

        <div className="bg-card border border-border rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="font-bold text-sm">عنوان التوصيل المحفوظ</p>
            <Link to="/checkout" className="text-xs font-semibold text-action hover:underline">
              {hasSavedAddress ? "تعديل العنوان" : "إضافة عنوان"}
            </Link>
          </div>
          {hasSavedAddress ? (
            <div className="flex items-start gap-2.5">
              <MapPin size={18} className="text-action mt-0.5 shrink-0" aria-hidden="true" />
              <div className="space-y-0.5 text-sm">
                <p className="font-semibold">
                  {guestAddress.recipientName || "عنوان التوصيل"}
                  {guestAddress.phone ? (
                    <span className="text-xs font-normal text-muted-foreground tabular-nums ms-2" dir="ltr">
                      {guestAddress.phone}
                    </span>
                  ) : null}
                </p>
                <p className="text-xs text-muted-foreground">
                  {[
                    guestAddress.district ? `حي ${guestAddress.district}` : "",
                    guestAddress.details,
                    guestAddress.city,
                  ]
                    .filter(Boolean)
                    .join("، ")}
                </p>
              </div>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              لا يوجد عنوان محفوظ على هذا الجهاز بعد. سيُحفظ تلقائياً عند إتمام الطلب الأول.
            </p>
          )}
        </div>

        <Link
          to="/notifications"
          className="bg-card border border-border rounded-2xl p-4 flex items-center gap-3"
        >
          <HelpCircle size={20} className="text-action shrink-0" aria-hidden="true" />
          <div className="flex-1">
            <p className="font-medium text-sm">الدعم والمساعدة</p>
            <p className="text-xs text-muted-foreground">قنوات التواصل وساعات عمل المتجر</p>
          </div>
          <ChevronLeft size={18} className="text-muted-foreground" aria-hidden="true" />
        </Link>

        {isAuthenticated && (
          <button
            type="button"
            onClick={logout}
            className="w-full border border-destructive/30 text-destructive rounded-2xl h-12 font-bold flex items-center justify-center gap-2 select-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-action"
          >
            <LogOut size={18} aria-hidden="true" /> تسجيل الخروج
          </button>
        )}

        <AlertDialog>
          <AlertDialogTrigger asChild>
            <button
              type="button"
              className="w-full border border-border text-muted-foreground rounded-2xl h-12 font-semibold flex items-center justify-center gap-2 select-none hover:bg-secondary/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-action"
            >
              <RotateCcw size={17} aria-hidden="true" /> مسح بيانات المتصفح المحلية
            </button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>مسح بيانات المتصفح المحلية</AlertDialogTitle>
              <AlertDialogDescription>
                سيتم مسح السلة، المفضلة، العنوان المحفوظ، وسجل التتبع المحلي من هذا المتصفح فقط.
                لن تتأثر الطلبات المسجّلة في الخادم.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>إلغاء</AlertDialogCancel>
              <AlertDialogAction onClick={resetLocalPreferences}>تأكيد المسح</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <p className="text-center text-xs text-muted-foreground pb-2">
          FRESH · خضروات وفواكه طازجة يومياً
        </p>
      </div>
    </div>
  );
}