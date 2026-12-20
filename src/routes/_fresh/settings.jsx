import { createFileRoute, Link } from "@tanstack/react-router";
import { LogOut, KeyRound, Package, Globe, Banknote } from "lucide-react";
import { toast } from "sonner";
import { SubHeader } from "@/components/fresh/SubHeader";
import { SettingsSection } from "@/components/settings/SettingsSection";
import { ThemeSelector } from "@/components/settings/ThemeSelector";
import { ThemePreview } from "@/components/settings/ThemePreview";
import { NotificationPreferences } from "@/components/settings/NotificationPreferences";
import { StoreSettingsForm } from "@/components/settings/StoreSettingsForm";
import { Button } from "@/components/ui/button";
import { usePreferences } from "@/lib/preferencesContext";
import { useAuth } from "@/lib/AuthContext";
import { canManageStoreSettings } from "@/lib/adminValidation";
import { storeSettingsQueryOptions } from "@/lib/storefrontQueries";

export const Route = createFileRoute("/_fresh/settings")({
  ssr: false,
  head: () => ({ meta: [{ title: "FRESH — الإعدادات" }, { name: "robots", content: "noindex, nofollow" }] }),
  loader: async ({ context }) => ({
    storeSettings: await context.queryClient.ensureQueryData(storeSettingsQueryOptions()),
  }),
  component: SettingsScreen,
});

const linkRow =
  "flex items-center gap-2 rounded-xl border border-border px-3 h-11 text-sm font-semibold hover:bg-muted transition min-h-[44px]";

function SettingsScreen() {
  const { storeSettings } = Route.useLoaderData();
  const { preferences, setThemePreference, setNotificationPreference, isAuthenticated } =
    usePreferences();
  const { user, logout } = useAuth();
  const isAdmin = canManageStoreSettings(user);

  const chooseTheme = (theme) => {
    setThemePreference(theme);
    toast.success("تم حفظ المظهر");
  };

  const changeNotifications = (patch) => {
    setNotificationPreference(patch);
    toast.success("تم حفظ تفضيلات الإشعارات");
  };

  return (
    <div>
      <SubHeader title="الإعدادات" />
      <div className="px-4 pt-2 pb-6 space-y-4">
        <SettingsSection title="المظهر" description="اختر مظهر التطبيق المفضّل لديك.">
          <ThemeSelector value={preferences.theme} onChange={chooseTheme} />
          <ThemePreview />
        </SettingsSection>

        <SettingsSection title="اللغة والمنطقة">
          <ul className="divide-y divide-border">
            <Row icon={Globe} label="اللغة" value="العربية (RTL)" />
            <Row icon={Banknote} label="العملة" value="الريال السعودي (ر.س)" />
          </ul>
        </SettingsSection>

        <SettingsSection
          title="الإشعارات"
          description="تُحفظ تفضيلاتك في حسابك. الإشعارات الفورية غير مُفعّلة حالياً."
        >
          <NotificationPreferences
            value={preferences.notifications}
            onChange={changeNotifications}
          />
        </SettingsSection>

        <SettingsSection title="الحساب والأمان">
          {isAuthenticated ? (
            <div className="space-y-3">
              <div>
                <p className="text-sm font-semibold">{user?.full_name || "مستخدم"}</p>
                <p className="text-xs text-muted-foreground" dir="ltr">
                  {user?.email}
                </p>
              </div>
              <div className="grid gap-2">
                <Link to="/orders" className={linkRow}>
                  <Package size={16} className="text-action" /> طلباتي
                </Link>
                <Link to="/forgot-password" className={linkRow}>
                  <KeyRound size={16} className="text-action" /> تغيير كلمة المرور
                </Link>
                <Button
                  variant="outline"
                  onClick={() => logout()}
                  className="justify-start min-h-[44px]"
                >
                  <LogOut size={16} /> تسجيل الخروج
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                أنت تستعرض كزائر. سجّل دخولك لإدارة حسابك وطلباتك.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <Link to="/login" className={linkRow + " justify-center"}>
                  تسجيل الدخول
                </Link>
                <Link to="/register" className={linkRow + " justify-center"}>
                  إنشاء حساب
                </Link>
              </div>
            </div>
          )}
        </SettingsSection>

        {isAdmin && (
          <SettingsSection
            title="إعدادات المتجر"
            description="إعدادات عامة تظهر لجميع العملاء. للمشرفين فقط."
          >
            <StoreSettingsForm initial={storeSettings} />
          </SettingsSection>
        )}

        <p className="text-center text-xs text-muted-foreground pt-2">FRESH · الإعدادات</p>
      </div>
    </div>
  );
}

function Row({ icon: Icon, label, value }) {
  return (
    <li className="flex items-center gap-3 py-3">
      <Icon size={18} className="text-action" />
      <span className="flex-1 text-sm font-medium">{label}</span>
      <span className="text-sm text-muted-foreground">{value}</span>
    </li>
  );
}