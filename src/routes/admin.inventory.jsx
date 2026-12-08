import { createFileRoute, Link } from "@tanstack/react-router";
import { Boxes, ArrowDownRight, ArrowUpRight, HandCoins, Loader2 } from "lucide-react";
import { adminListProducts, adminListStockMovements } from "@/lib/server-fns";
import { PageHeader } from "@/components/admin/AdminUi";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin/inventory")({
  head: () => ({ meta: [{ title: "FRESH — المخزون" }] }),
  loader: async () => {
    const [products, movements] = await Promise.all([
      adminListProducts(),
      adminListStockMovements(),
    ]);
    return { products, movements };
  },
  pendingComponent: () => (
    <div className="flex items-center justify-center py-24 text-muted-foreground">
      <Loader2 className="animate-spin" size={20} />
    </div>
  ),
  errorComponent: ({ error }) => (
    <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
      تعذر تحميل بيانات المخزون. {error?.message || ""}
    </div>
  ),
  component: InventoryScreen,
});

const TYPE_META = {
  order_deduct: { label: "خصم طلب", icon: ArrowDownRight, tone: "text-destructive bg-destructive/10" },
  order_restore: { label: "استرجاع إلغاء", icon: ArrowUpRight, tone: "text-action bg-action/10" },
  admin_adjust: { label: "تعديل يدوي", icon: HandCoins, tone: "text-primary bg-primary/10" },
};

function stockTone(stock) {
  if (!Number.isFinite(stock)) return { label: "—", cls: "bg-muted text-muted-foreground" };
  if (stock <= 0) return { label: "نفد المخزون", cls: "bg-destructive/10 text-destructive" };
  if (stock <= 10) return { label: "مخزون منخفض", cls: "bg-accent/15 text-accent-foreground" };
  return { label: "متوفر", cls: "bg-action/10 text-action" };
}

function InventoryScreen() {
  const { products, movements } = Route.useLoaderData();
  const nameById = Object.fromEntries(products.map((p) => [p.id, p.name]));

  return (
    <div>
      <PageHeader title="المخزون" subtitle="كميات المنتجات الحالية وسجل حركات المخزون" />

      <section className="mb-8">
        <div className="flex items-center gap-2 mb-3">
          <Boxes size={18} className="text-primary" />
          <h2 className="font-bold text-sm">المنتجات حسب المخزون</h2>
        </div>
        {products.length === 0 ? (
          <div className="text-center text-sm text-muted-foreground py-12 border border-dashed border-border rounded-2xl">
            لا توجد منتجات.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-border bg-card">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="text-start font-semibold p-3">المنتج</th>
                  <th className="text-start font-semibold p-3">المخزون الحالي</th>
                  <th className="text-start font-semibold p-3">الحالة</th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => {
                  const t = stockTone(p.stock);
                  return (
                    <tr key={p.id} className="border-t border-border">
                      <td className="p-3 font-semibold">{p.name}</td>
                      <td className="p-3">
                        <span className={cn(p.stock <= 0 ? "text-destructive font-bold" : p.stock <= 10 ? "text-accent font-bold" : "")}>
                          {Number.isFinite(p.stock) ? p.stock : "—"}
                        </span>
                      </td>
                      <td className="p-3">
                        <span className={cn("inline-block rounded-full px-2 py-0.5 text-xs font-semibold", t.cls)}>{t.label}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section>
        <h2 className="font-bold text-sm mb-3">أحدث حركات المخزون</h2>
        {movements.length === 0 ? (
          <div className="text-center text-sm text-muted-foreground py-12 border border-dashed border-border rounded-2xl">
            لا توجد حركات مخزون بعد. ستظهر هنا عند إتمام الطلبات أو إلغائها.
          </div>
        ) : (
          <div className="space-y-2">
            {movements.map((m) => {
              const meta = TYPE_META[m.type] || TYPE_META.admin_adjust;
              const Icon = meta.icon;
              const time = m.created_date ? new Date(m.created_date).toLocaleString("ar-SA", { dateStyle: "short", timeStyle: "short" }) : "";
              return (
                <div key={m.id} className="rounded-xl border border-border bg-card p-3 flex items-start gap-3">
                  <span className={cn("w-9 h-9 rounded-full grid place-items-center shrink-0", meta.tone)}>
                    <Icon size={16} />
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-sm">{nameById[m.productId] || m.productId}</span>
                      <span className={cn("inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold", meta.tone)}>{meta.label}</span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      التغيير: <span className={cn("font-bold", m.quantityChange < 0 ? "text-destructive" : "text-action")}>
                        {m.quantityChange > 0 ? "+" : ""}{m.quantityChange}
                      </span>
                      {Number.isFinite(m.stockBefore) && Number.isFinite(m.stockAfter) && (
                        <span className="mx-1">({m.stockBefore} ← {m.stockAfter})</span>
                      )}
                      {m.reason && <span className="mx-1">· {m.reason}</span>}
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      {time}
                      {m.orderId && (
                        <>
                          {" · "}
                          <Link to={`/admin/orders/${m.orderId}`} className="text-primary hover:underline">الطلب</Link>
                        </>
                      )}
                      {m.actor && m.actor !== "system" && <span className="mx-1">· بواسطة مشرف</span>}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}