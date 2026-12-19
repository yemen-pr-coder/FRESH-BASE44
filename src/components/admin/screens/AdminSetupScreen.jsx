import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ShieldCheck, Lock, Mail, Loader2, CheckCircle2, ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { BrandLogo } from "@/components/fresh/BrandLogo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function AdminSetupScreen() {
  const [status, setStatus] = useState({ loading: true, setupRequired: false, reason: "" });
  const [csrfToken, setCsrfToken] = useState("");
  const [email, setEmail] = useState("admin@fresh.sa");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadSetupStatus = async () => {
    const res = await fetch("/api/admin/setup", { credentials: "include" });
    const data = await res.json();
    return data;
  };

  useEffect(() => {
    let active = true;
    loadSetupStatus()
      .then((data) => {
        if (!active) return;
        setCsrfToken(data?.csrfToken || "");
        setStatus({
          loading: false,
          setupRequired: Boolean(data?.setupRequired),
          reason: data?.reason || "",
        });
      })
      .catch(() => {
        if (active) {
          setStatus({ loading: false, setupRequired: false, reason: "ERROR" });
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (password.length < 8) {
      setError("كلمة المرور يجب أن تتكون من 8 أحرف على الأقل.");
      return;
    }
    if (password !== confirmPassword) {
      setError("كلمتا المرور غير متطابقتين.");
      return;
    }

    setSubmitting(true);
    try {
      let activeToken = csrfToken;
      if (!activeToken) {
        const refreshed = await loadSetupStatus();
        activeToken = refreshed?.csrfToken || "";
        setCsrfToken(activeToken);
      }

      const res = await fetch("/api/admin/setup", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "XMLHttpRequest",
          "X-CSRF-Token": activeToken,
        },
        body: JSON.stringify({ email, password, confirmPassword }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 403 && payload?.code === "INVALID_CSRF") {
          const refreshed = await loadSetupStatus().catch(() => null);
          if (refreshed?.csrfToken) setCsrfToken(refreshed.csrfToken);
        }
        throw new Error(payload?.error || "تعذر إنشاء حساب المدير");
      }
      toast.success("تم إنشاء حساب المدير الأول وتسجيل الدخول بنجاح");
      window.location.assign("/admin");
    } catch (err) {
      setError(err?.message || "حدث خطأ غير متوقع");
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-sm space-y-5">
        <div className="flex items-center justify-between border-b border-border pb-4">
          <div className="flex items-center gap-2.5">
            <BrandLogo size={36} />
            <div>
              <h1 className="font-heading text-lg font-extrabold text-primary">إعداد المدير الأول</h1>
              <p className="text-xs text-muted-foreground">FRESH — تهيئة لوحة الإدارة</p>
            </div>
          </div>
          <ShieldCheck size={24} className="text-primary" aria-hidden="true" />
        </div>

        {status.loading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
            <Loader2 size={18} className="animate-spin" aria-hidden="true" />
            جارٍ التحقق من حالة النظام...
          </div>
        ) : !status.setupRequired ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-border bg-muted/40 p-4 flex items-start gap-3">
              <CheckCircle2 size={20} className="text-primary mt-0.5 shrink-0" aria-hidden="true" />
              <div className="space-y-1 text-sm">
                <p className="font-bold">إعداد المدير مكتمل ومغلق</p>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {status.reason === "ENV_CONFIGURED"
                    ? "بيانات المدير مهيأة عبر متغيرات البيئة (SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD) على الخادم."
                    : "يوجد حساب مدير مسجّل بالفعل في النظام. لأسباب أمنية، تُغلق صفحة الإعداد الأولي بعد إنشاء أول مدير."}
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <Button asChild className="h-11">
                <Link to="/login" search={{ returnTo: "/admin" }}>
                  تسجيل الدخول إلى لوحة الإدارة
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              </Button>
              <Button asChild variant="outline" className="h-11">
                <Link to="/">العودة إلى المتجر</Link>
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <p className="text-xs leading-relaxed text-muted-foreground">
              لم يتم العثور على حساب مدير بعد. أنشئ أول حساب مدير (Role: admin) لبدء إدارة المنتجات
              والطلبات والصلاحيات. ستُقفل هذه الصفحة تلقائياً بعد الحفظ.
            </p>

            <div className="space-y-1.5">
              <Label htmlFor="setup-email">البريد الإلكتروني للمدير *</Label>
              <div className="relative">
                <Mail
                  size={16}
                  className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  id="setup-email"
                  type="email"
                  dir="ltr"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="ps-9"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="setup-password">كلمة المرور (8 أحرف على الأقل) *</Label>
              <div className="relative">
                <Lock
                  size={16}
                  className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  id="setup-password"
                  type="password"
                  dir="ltr"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="ps-9"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="setup-confirm">تأكيد كلمة المرور *</Label>
              <div className="relative">
                <Lock
                  size={16}
                  className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  id="setup-confirm"
                  type="password"
                  dir="ltr"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="ps-9"
                />
              </div>
            </div>

            {error && (
              <p className="rounded-lg bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
                {error}
              </p>
            )}

            <Button type="submit" disabled={submitting} className="w-full h-11 font-bold">
              {submitting ? (
                <>
                  <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                  جارٍ إنشاء الحساب...
                </>
              ) : (
                "إنشاء حساب المدير والدخول"
              )}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
