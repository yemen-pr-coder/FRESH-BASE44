import { useState } from "react";
import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { User, Mail, Lock } from "lucide-react";
import { useDemoAuth } from "@/lib/demoAuthContext";
import { AuthShell } from "@/components/fresh/AuthShell";
import { DemoBadge } from "@/components/fresh/DemoBadge";

export const Route = createFileRoute("/register")({
  ssr: false,
  head: () => ({
    meta: [{ title: "FRESH — إنشاء حساب" }, { name: "robots", content: "noindex, nofollow" }],
  }),
  component: RegisterScreen,
});

function RegisterScreen() {
  const { register } = useDemoAuth();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  const submit = (e) => {
    e.preventDefault();
    if (!name.trim() || !email.trim() || !password.trim()) {
      setError("يرجى تعبئة جميع الحقول");
      return;
    }
    register(name.trim(), email.trim());
    navigate({ to: "/" });
  };

  return (
    <AuthShell title="إنشاء حساب جديد" subtitle="انضم إلى FRESH واستمتع بالتوصيل الطازج">
      <form onSubmit={submit} className="space-y-4">
        <div className="flex items-center gap-2">
          <DemoBadge />
          <span className="text-xs text-muted-foreground">حساب تجريبي — لا يتصل بخادم</span>
        </div>
        <Field icon={User} label="الاسم" type="text" value={name} onChange={setName} placeholder="اسمك الكامل" />
        <Field icon={Mail} label="البريد الإلكتروني" type="email" value={email} onChange={setEmail} placeholder="you@example.com" />
        <Field icon={Lock} label="كلمة المرور" type="password" value={password} onChange={setPassword} placeholder="••••••" />
        {error && <p className="text-destructive text-sm">{error}</p>}
        <button
          type="submit"
          className="w-full bg-action text-action-foreground rounded-2xl h-12 font-bold active:scale-[0.98] transition"
        >
          إنشاء الحساب
        </button>
        <p className="text-center text-sm text-muted-foreground">
          لديك حساب؟{" "}
          <Link to="/login" className="text-action font-semibold">
            تسجيل الدخول
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}

function Field({ icon: Icon, label, type, value, onChange, placeholder }) {
  return (
    <label className="block">
      <span className="text-sm font-semibold mb-1 block">{label}</span>
      <div className="flex items-center gap-2 bg-card border border-border rounded-2xl px-3 h-12 focus-within:ring-2 focus-within:ring-action">
        <Icon size={18} className="text-muted-foreground" />
        <input
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="flex-1 bg-transparent outline-none text-sm"
        />
      </div>
    </label>
  );
}