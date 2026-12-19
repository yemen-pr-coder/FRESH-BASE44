import { Link } from "@tanstack/react-router";
import { AlertTriangle, Lock } from "lucide-react";
import { useState } from "react";
import { auth } from "@/api/authClient";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { AuthError, SubmitButton } from "@/components/auth/parts";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// The /reset-password page; handles ?token= securely and displays actual API status.
export function ResetPasswordPage() {
  const token =
    typeof window !== "undefined"
      ? new URLSearchParams(window.location.search).get("token")
      : null;
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (password !== confirm) {
      setError("كلمتا المرور غير متطابقتين");
      return;
    }
    setBusy(true);
    try {
      const res = await auth.resetPassword({ resetToken: token, newPassword: password });
      if (!res?.ok) {
        setError(res?.message || "قريباً — تواصل مع الدعم");
        setBusy(false);
        return;
      }
      if (typeof window !== "undefined") {
        window.location.assign("/login");
      }
    } catch (err) {
      setError(err?.message || "قريباً — تواصل مع الدعم");
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <AuthLayout
        icon={AlertTriangle}
        title="رابط استعادة غير صالح"
        subtitle="الرابط المستخدم غير مكتمل أو انتهت صلاحيته"
        footer={
          <Link to="/forgot-password" className="font-medium text-primary hover:underline">
            العودة لصفحة استعادة كلمة المرور
          </Link>
        }
      >
        <p className="text-center text-sm text-foreground">
          قريباً — تواصل مع الدعم لإعادة تعيين كلمة المرور لحسابك.
        </p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      icon={Lock}
      title="تعيين كلمة مرور جديدة"
      subtitle="أدخل كلمة المرور الجديدة أدناه"
    >
      <AuthError>{error}</AuthError>
      <form onSubmit={submit} className="space-y-4" dir="rtl">
        <div className="space-y-2">
          <Label htmlFor="reset-password">كلمة المرور الجديدة</Label>
          <div className="relative">
            <Lock
              className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id="reset-password"
              type="password"
              autoComplete="new-password"
              autoFocus
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-12 pr-10"
              required
            />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="reset-confirm">تأكيد كلمة المرور</Label>
          <div className="relative">
            <Lock
              className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id="reset-confirm"
              type="password"
              autoComplete="new-password"
              placeholder="••••••••"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className="h-12 pr-10"
              required
            />
          </div>
        </div>
        <SubmitButton busy={busy} busyLabel="جارٍ التحديث...">
          حفظ كلمة المرور الجديدة
        </SubmitButton>
      </form>
    </AuthLayout>
  );
}
