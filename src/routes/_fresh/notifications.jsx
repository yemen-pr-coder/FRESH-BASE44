import { createFileRoute } from "@tanstack/react-router";
import { Bell, MessageCircle, Phone } from "lucide-react";
import { SubHeader } from "@/components/fresh/SubHeader";
import { DemoBadge } from "@/components/fresh/DemoBadge";

export const Route = createFileRoute("/_fresh/notifications")({
  ssr: false,
  head: () => ({ meta: [{ title: "FRESH — الإشعارات" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: NotificationsScreen,
});

const NOTIFS = [
  { id: 1, title: "عرض خاص على الفواكه", text: "خصم ١٥٪ هذا الأسبوع على الفواكه الموسمية.", time: "منذ ساعة" },
  { id: 2, title: "تم تأكيد طلبك", text: "طلبك FRESH-1042 قيد التجهيز.", time: "أمس" },
  { id: 3, title: "خضروات طازجة وصلت", text: "تشكيلة جديدة من الورقيات متوفرة الآن.", time: "منذ يومين" },
];

function NotificationsScreen() {
  return (
    <div>
      <SubHeader title="الإشعارات والدعم" />
      <div className="px-4 pt-2 space-y-3">
        {NOTIFS.map((n) => (
          <div key={n.id} className="bg-card border border-border rounded-2xl p-4 flex gap-3">
            <div className="w-10 h-10 rounded-full bg-action/10 grid place-items-center text-action shrink-0">
              <Bell size={18} />
            </div>
            <div className="flex-1">
              <p className="font-bold text-sm">{n.title}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{n.text}</p>
              <p className="text-xs text-muted-foreground mt-1">{n.time}</p>
            </div>
          </div>
        ))}

        <div className="bg-card border border-border rounded-2xl p-4 space-y-3">
          <p className="font-bold text-sm">تواصل معنا</p>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-action/10 grid place-items-center text-action">
              <MessageCircle size={18} />
            </div>
            <div className="flex-1">
              <p className="text-sm font-semibold">الدردشة</p>
              <p className="text-xs text-muted-foreground">متاحة من ٨ص إلى ١٢م</p>
            </div>
            <DemoBadge />
          </div>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-action/10 grid place-items-center text-action">
              <Phone size={18} />
            </div>
            <div className="flex-1">
              <p className="text-sm font-semibold">الهاتف</p>
              <p className="text-xs text-muted-foreground">٩٢٠٠٠٠٠٠٠ (تجريبي)</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}