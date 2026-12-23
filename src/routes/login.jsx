import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Mail, Lock, Loader2, ShieldCheck } from "lucide-react";
import { AuthShell } from "@/components/fresh/AuthShell";
import { safeReturnTo } from "@/lib/authReturnTo";

export const Route = createFileRoute("/login")({
  ssr: false,
  head: () => ({
    meta: [{ title: "FRESH — تسجيل الدخول" }, { name: "robots", content: "noindex, nofollow" }],
  }),
  component: LoginScreen,
});

function LoginScreen() {
  const returnTo = safeReturnTo();
  const isAdminTarget = returnTo.startsWith("/admin");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [setupRequired, setSetupRequired] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/setup", { credentials: "same-origin" })
      .then((r) => r.json())
      .then((data) => {
        if (active && data?.setupRequired) setSetupRequired(true);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setError("يرجى إدخال البريد الإلكتروني وكلمة المرور");
      return;
    }

    setBusy(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: cleanEmail, password }),
      });

      const payload = await res.json().catch(() => ({}));
      if (res.ok && payload?.user) {
        window.location.assign(returnTo || "/");
        return;
      }

      setError(
        payload?.error ||
          (res.status >= 500
            ? "حدث خطأ في الخادم أثناء تسجيل الدخول (500) — راجع إعدادات الخادم"
            : isAdminTarget
              ? "بيانات دخول الإدارة غير صحيحة"
              : "البريد الإلكتروني أو كلمة المرور غير صحيحة"),
      );
      setBusy(false);
    } catch {
      setError("تعذر الاتصال بخادم المصادقة، حاول مرة أخرى");
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title={isAdminTarget ? "دخول لوحة الإدارة" : "مرحباً بعودتك"}
      subtitle={
        isAdminTarget
          ? "سجّل دخولك بحساب الإدارة أو الموظفين"
          : "سجّل دخولك لمتابعة طلباتك والتسوق السريع"
      }
    >
      <form onSubmit={submit} className="space-y-4">
        {setupRequired && (
          <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 text-xs space-y-1.5">
            <p className="font-bold text-primary flex items-center gap-1.5">
              <ShieldCheck size={15} aria-hidden="true" />
              لم يتم إعداد حساب المدير الأول بعد
            </p>
            <Link
              to="/admin/setup"
              className="inline-block font-bold text-action underline underline-offset-4"
            >
              انتقل إلى /admin/setup لإنشاء أول حساب مدير
            </Link>
          </div>
        )}
        <Field
          icon={Mail}
          label="البريد الإلكتروني"
          type="email"
          autoComplete="email"
          value={email}
          onChange={setEmail}
          placeholder="you@example.com"
          disabled={busy}
        />
        <Field
          icon={Lock}
          label="كلمة المرور"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={setPassword}
          placeholder="••••••••"
          disabled={busy}
        />
        <div className="flex justify-end">
          <Link
            to="/forgot-password"
            className="text-xs font-semibold text-action hover:underline"
          >
            نسيت كلمة المرور؟
          </Link>
        </div>
        {error && (
          <p role="alert" className="text-destructive text-sm font-medium">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="w-full bg-action text-action-foreground rounded-2xl h-12 font-bold active:scale-[0.98] transition flex items-center justify-center gap-2 disabled:opacity-60"
        >
          {busy ? <Loader2 size={17} className="animate-spin" aria-hidden="true" /> : null}
          {busy ? "جارٍ التحقق..." : "تسجيل الدخول"}
        </button>
        <p className="text-center text-sm text-muted-foreground">
          ليس لديك حساب؟{" "}
          <Link
            to="/register"
            search={returnTo && returnTo !== "/" ? { returnTo } : undefined}
            className="text-action font-semibold"
          >
            إنشاء حساب
          </Link>
        </p>
        <Link to="/" className="block text-center text-sm text-muted-foreground hover:text-foreground">
          تسوق كضيف بدون حساب
        </Link>
      </form>
    </AuthShell>
  );
}

function Field({ icon: Icon, label, type, value, onChange, placeholder, autoComplete, disabled }) {
  return (
    <label className="block">
      <span className="text-sm font-semibold mb-1 block">{label}</span>
      <div className="flex items-center gap-2 bg-card border border-border rounded-2xl px-3 h-12 focus-within:ring-2 focus-within:ring-action">
        <Icon size={18} className="text-muted-foreground shrink-0" aria-hidden="true" />
        <input
          type={type}
          dir="auto"
          autoComplete={autoComplete}
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="flex-1 bg-transparent outline-none text-sm"
        />
      </div>
    </label>
  );
}