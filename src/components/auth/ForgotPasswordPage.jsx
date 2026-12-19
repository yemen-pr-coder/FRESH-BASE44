import { ArrowRight, Mail } from "lucide-react";
import { useState } from "react";
import { auth } from "@/api/authClient";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { AuthError, AuthLink, SubmitButton } from "@/components/auth/parts";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { safeReturnTo } from "@/lib/authReturnTo";

// The /forgot-password page. Always reflects the actual response from
// auth.resetPasswordRequest rather than showing a false confirmation.
export function ForgotPasswordPage() {
  const returnTo = safeReturnTo();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await auth.resetPasswordRequest(email);
      if (res?.ok) {
        setFeedback({
          ok: true,
          message: res.message || "تم إرسال تعليمات استعادة كلمة المرور إلى بريدك الإلكتروني.",
        });
      } else {
        setFeedback({
          ok: false,
          message: res?.message || "قريباً — تواصل مع الدعم",
        });
      }
    } catch (err) {
      setFeedback({
        ok: false,
        message: err?.message || "قريباً — تواصل مع الدعم",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      icon={Mail}
      title="استعادة كلمة المرور"
      subtitle="أدخل بريدك الإلكتروني المسجّل في المتجر"
    >
      {feedback?.ok ? (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-center text-sm text-emerald-900">
          {feedback.message}
        </p>
      ) : (
        <div className="space-y-4">
          {feedback?.message ? <AuthError>{feedback.message}</AuthError> : null}
          <form onSubmit={submit} className="space-y-4" dir="rtl">
            <div className="space-y-2">
              <Label htmlFor="forgot-email">البريد الإلكتروني</Label>
              <div className="relative">
                <Mail
                  className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  id="forgot-email"
                  type="email"
                  autoComplete="email"
                  autoFocus
                  placeholder="name@example.com"
                  dir="ltr"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="h-12 pr-10 text-left"
                  required
                />
              </div>
            </div>
            <SubmitButton busy={busy} busyLabel="جارٍ التحقق...">
              طلب استعادة كلمة المرور
            </SubmitButton>
          </form>
        </div>
      )}
      <p className="mt-6 text-center text-sm text-muted-foreground">
        <AuthLink to="/login" returnTo={returnTo}>
          <ArrowRight className="ml-1 inline h-3 w-3" aria-hidden="true" />
          العودة إلى تسجيل الدخول
        </AuthLink>
      </p>
    </AuthLayout>
  );
}
