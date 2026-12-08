import { Store, Truck, Info } from "lucide-react";
import { formatSar } from "@/lib/money";

// Store rules as configured by the admin (StoreSettings). Display only: the
// same values are re-resolved on the server when the order is placed.
export function StoreNotice({ settings, className = "" }) {
  if (!settings) return null;
  const fee = Number(settings.deliveryFeeHalalas) || 0;
  const freeOver = Number(settings.freeDeliveryOverHalalas) || 0;
  const minOrder = Number(settings.minOrderHalalas) || 0;

  const items = [];
  if (fee > 0) items.push({ icon: Truck, text: `رسوم التوصيل ${formatSar(fee)}` });
  if (freeOver > 0)
    items.push({ icon: Truck, text: `توصيل مجاني فوق ${formatSar(freeOver)}` });
  if (minOrder > 0) items.push({ icon: Info, text: `الحد الأدنى للطلب ${formatSar(minOrder)}` });

  return (
    <div className={`fresh-card flex flex-col gap-2 p-4 ${className}`}>
      {settings.isOpen === false && (
        <p className="flex items-center gap-2 rounded-lg bg-warning-soft px-3 py-2 text-2xs font-semibold text-warning">
          <Store size={14} aria-hidden="true" />
          المتجر مغلق حالياً ولا يستقبل طلبات جديدة.
        </p>
      )}
      {settings.openingHours && (
        <p className="flex items-center gap-2 text-2xs text-muted-foreground">
          <Store size={14} aria-hidden="true" />
          {settings.openingHours}
        </p>
      )}
      {items.length > 0 && (
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-2xs text-muted-foreground">
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.text} className="flex items-center gap-1.5">
                <Icon size={14} aria-hidden="true" />
                {item.text}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}