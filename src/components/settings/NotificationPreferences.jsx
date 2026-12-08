import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";

const ROWS = [
  { key: "orderUpdates", label: "تحديثات الطلبات", desc: "حالة الطلب والتوصيل" },
  { key: "promoOffers", label: "العروض والخصومات", desc: "العروض الموسمية والتخفيضات" },
];

// Notification preference switches. Toggling persists immediately.
export function NotificationPreferences({ value, onChange }) {
  return (
    <div className="divide-y divide-border">
      {ROWS.map((row) => (
        <div key={row.key} className="flex items-center gap-3 py-3">
          <div className="flex-1">
            <Label htmlFor={`notif-${row.key}`} className="text-sm">
              {row.label}
            </Label>
            <p className="text-xs text-muted-foreground mt-0.5">{row.desc}</p>
          </div>
          <Switch
            id={`notif-${row.key}`}
            checked={!!value[row.key]}
            onCheckedChange={(checked) => onChange({ [row.key]: checked })}
          />
        </div>
      ))}
    </div>
  );
}