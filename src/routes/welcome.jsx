import { createFileRoute, Link } from "@tanstack/react-router";
import { Leaf, Truck, ShieldCheck } from "lucide-react";
import { BrandLogo } from "@/components/fresh/BrandLogo";
import { AuthShell } from "@/components/fresh/AuthShell";

export const Route = createFileRoute("/welcome")({
  head: () => ({ meta: [{ title: "FRESH — مرحباً" }] }),
  component: WelcomeScreen,
});

function WelcomeScreen() {
  return (
    <AuthShell>
      <div className="flex flex-col items-center text-center gap-2 pt-6">
        <BrandLogo size={56} />
        <h1 className="font-heading font-bold text-2xl mt-2">فواكه وخضروات طازجة إلى بابك</h1>
        <p className="text-muted-foreground text-sm">اطلب أفضل المنتجات الطازجة من المزرعة مباشرةً.</p>
      </div>

      <div className="grid gap-3 mt-8">
        <Feature icon={Truck} title="توصيل سريع" text="توصيل في نفس اليوم للرياض." />
        <Feature icon={Leaf} title="طازج يومياً" text="منتجات طازجة منتقاة بعناية." />
        <Feature icon={ShieldCheck} title="دفع آمن" text="خيارات دفع متعددة وآمنة." />
      </div>

      <div className="mt-8 space-y-3">
        <Link
          to="/login"
          className="block w-full bg-action text-action-foreground rounded-2xl h-12 leading-[3rem] font-bold text-center"
        >
          تسجيل الدخول
        </Link>
        <Link
          to="/register"
          className="block w-full border border-border rounded-2xl h-12 leading-[3rem] font-bold text-center"
        >
          إنشاء حساب جديد
        </Link>
        <Link to="/" className="block text-center text-sm text-muted-foreground">
          تصفح كزائر
        </Link>
      </div>
    </AuthShell>
  );
}

function Feature({ icon: Icon, title, text }) {
  return (
    <div className="flex items-center gap-3 bg-card border border-border rounded-2xl p-3">
      <div className="w-10 h-10 rounded-full bg-action/10 grid place-items-center text-action">
        <Icon size={20} />
      </div>
      <div>
        <p className="font-semibold text-sm">{title}</p>
        <p className="text-xs text-muted-foreground">{text}</p>
      </div>
    </div>
  );
}