import { Link } from "@tanstack/react-router";
import { ShieldAlert, Store } from "lucide-react";

export function ForbiddenScreen() {
  return (
    <div className="min-h-screen bg-background grid place-items-center p-6">
      <div className="max-w-sm w-full text-center space-y-4">
        <div className="w-16 h-16 rounded-full bg-destructive/10 grid place-items-center mx-auto">
          <ShieldAlert className="text-destructive" size={32} />
        </div>
        <h1 className="font-bold text-xl">لا تملك صلاحية الوصول</h1>
        <p className="text-sm text-muted-foreground">
          هذه الصفحة مخصصة للمشرفين فقط. إذا كنت تملك حساب إدارة، سجّل الدخول بحساب المشرف.
        </p>
        <Link
          to="/"
          className="inline-flex items-center gap-2 bg-primary text-primary-foreground rounded-2xl px-6 h-11 font-bold"
        >
          <Store size={18} /> العودة للمتجر
        </Link>
      </div>
    </div>
  );
}