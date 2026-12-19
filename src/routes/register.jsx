import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { User, Mail, Lock, Loader2 } from "lucide-react";
import { auth } from "@/api/authClient";
import { AuthShell } from "@/components/fresh/AuthShell";
import { safeReturnTo } from "@/lib/authReturnTo";

export const Route = createFileRoute("/register")({
  ssr: false,
  head: () => ({
    meta: [{ title: "FRESH — إنشاء حساب" }, { name: "robots", content: "noindex, nofollow" }],
  }),
  component: RegisterScreen,
});

function RegisterScreen() {
  const returnTo = safeReturnTo();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError("");

    const cleanName = name.trim();
    const cleanEmail = email.trim();
    if (cleanName.length < 2) {
      setError("يرجى إدخال الاسم الكامل (حرفان على الأقل)");
      return;
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError("يرجى إدخال بريد إلكتروني صحيح");
      return;
    }
    if (password.length < 8) {
      setError("كلمة المرور يجب أن لا تقل عن 8 أحرف");
      return;
    }
    if (password !== confirmPassword) {
      setError("كلمتا المرور غير متطابقتين");
      return;
    }

    setBusy(true);
    try {
      await auth.register({
        name: cleanName,
        email: cleanEmail,
        password,
      });
      window.location.assign(returnTo || "/");
    } catch (err) {
      setError(err?.message || "تعذر إنشاء الحساب، حاول مرة أخرى");
      setBusy(false);
    }
  };

  return (
    <AuthShell title="إنشاء حساب جديد" subtitle="احفظ طلباتك وتابعها من أي جهاز بسهولة">
      <form onSubmit={submit} className="space-y-4">
        <Field
          icon={User}
          label="الاسم الكامل"
          type="text"
          autoComplete="name"
          value={name}
          onChange={setName}
          placeholder="مثال: سارة الشمري"
          disabled={busy}
        />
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
          label="كلمة المرور (8 أحرف على الأقل)"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={setPassword}
          placeholder="••••••••"
          disabled={busy}
        />
        <Field
          icon={Lock}
          label="تأكيد كلمة المرور"
          type="password"
          autoComplete="new-password"
          value={confirmPassword}
          onChange={setConfirmPassword}
          placeholder="••••••••"
          disabled={busy}
        />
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
          {busy ? "جارٍ إنشاء الحساب..." : "إنشاء الحساب"}
        </button>
        <p className="text-center text-sm text-muted-foreground">
          لديك حساب؟{" "}
          <Link
            to="/login"
            search={returnTo && returnTo !== "/" ? { returnTo } : undefined}
            className="text-action font-semibold"
          >
            تسجيل الدخول
          </Link>
        </p>
        <Link to="/" className="block text-center text-sm text-muted-foreground hover:text-foreground">
          أو تصفح واشتَرِ كضيف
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