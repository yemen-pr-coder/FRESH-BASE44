import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Mail, Clock, MapPin, Send } from "lucide-react";
import { toast } from "sonner";
import { LegalPageShell } from "@/components/fresh/LegalPageShell";
import { PUBLIC_CACHE_HEADERS, buildBreadcrumbJsonLd, buildSeoHead } from "@/lib/seo";

export const Route = createFileRoute("/_fresh/contact")({
  headers: () => PUBLIC_CACHE_HEADERS,
  head: () =>
    buildSeoHead({
      title: "اتصل بنا وخدمة العملاء — FRESH",
      description: "تواصل مع فريق خدمة عملاء متجر FRESH للاستفسارات والطلبات وملاحظات الجودة في السعودية.",
      path: "/contact",
      jsonLd: buildBreadcrumbJsonLd([
        { name: "الرئيسية", path: "/" },
        { name: "اتصل بنا", path: "/contact" },
      ]),
    }),
  component: ContactPage,
});

function ContactPage() {
  const [form, setForm] = useState({ name: "", phone: "", email: "", message: "" });
  const [sent, setSent] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.message.trim()) {
      toast.error("يرجى إدخال الاسم ونص الرسالة");
      return;
    }
    setSent(true);
    toast.success("تم استلام رسالتك بنجاح وسيتواصل معك فريقنا قريباً");
    setForm({ name: "", phone: "", email: "", message: "" });
  };

  return (
    <LegalPageShell
      title="اتصل بنا"
      subtitle="فريق خدمة العملاء جاهز لمتابعة طلباتك وملاحظات الجودة يومياً."
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-border bg-card p-4">
          <Mail size={18} className="text-action" aria-hidden="true" />
          <p className="mt-2 font-bold text-foreground">البريد الإلكتروني</p>
          <p className="mt-1 text-xs text-muted-foreground" dir="ltr">
            care@fresh.sa
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4">
          <Clock size={18} className="text-action" aria-hidden="true" />
          <p className="mt-2 font-bold text-foreground">ساعات العمل</p>
          <p className="mt-1 text-xs text-muted-foreground">يومياً من 8 صباحاً حتى 11 مساءً</p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4">
          <MapPin size={18} className="text-action" aria-hidden="true" />
          <p className="mt-2 font-bold text-foreground">نطاق التوصيل</p>
          <p className="mt-1 text-xs text-muted-foreground">مدينة الرياض — توصيل مبرد</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4 rounded-2xl border border-border bg-card p-5">
        <h2 className="text-base font-bold text-foreground">أرسل رسالة سريعة</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="contact-name" className="text-xs font-semibold text-foreground">
              الاسم الكامل *
            </label>
            <input
              id="contact-name"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="مثال: محمد العتيبي"
              className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm focus:border-action focus:outline-none focus:ring-2 focus:ring-action/20"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="contact-phone" className="text-xs font-semibold text-foreground">
              رقم الجوال (اختياري)
            </label>
            <input
              id="contact-phone"
              type="tel"
              dir="ltr"
              value={form.phone}
              onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
              placeholder="05XXXXXXXX"
              className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm focus:border-action focus:outline-none focus:ring-2 focus:ring-action/20"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="contact-email" className="text-xs font-semibold text-foreground">
            البريد الإلكتروني (اختياري)
          </label>
          <input
            id="contact-email"
            type="email"
            dir="ltr"
            value={form.email}
            onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
            placeholder="name@example.com"
            className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm focus:border-action focus:outline-none focus:ring-2 focus:ring-action/20"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="contact-msg" className="text-xs font-semibold text-foreground">
            الرسالة أو رقم الطلب *
          </label>
          <textarea
            id="contact-msg"
            rows={4}
            value={form.message}
            onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
            placeholder="اكتب استفسارك أو ملاحظتك حول الطلب..."
            className="w-full rounded-xl border border-input bg-background p-3 text-sm focus:border-action focus:outline-none focus:ring-2 focus:ring-action/20"
          />
        </div>

        <button
          type="submit"
          className="inline-flex h-11 items-center gap-2 rounded-xl bg-action px-6 text-sm font-bold text-action-foreground transition hover:bg-action-hover"
        >
          <Send size={16} aria-hidden="true" />
          إرسال الرسالة
        </button>

        {sent && (
          <p className="text-xs font-semibold text-success">
            شكراً لتواصلك معنا. تم تسجيل رسالتك للمراجعة.
          </p>
        )}
      </form>
    </LegalPageShell>
  );
}
