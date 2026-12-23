import { useState } from "react";
import { Link, getRouteApi, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ArrowRight, Loader2, XCircle } from "lucide-react";
import { adminUpdateOrderStatus } from "@/lib/server-fns";
import { useAuth } from "@/lib/AuthContext";
import { hasPermission, PERMISSIONS } from "@/lib/rbac";
import { isValidStatusTransition, isTerminalStatus, ORDER_STATUSES } from "@/lib/adminValidation";
import { PageHeader, StatusBadge, STATUS_LABELS } from "@/components/admin/AdminUi";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog, AlertDialogTrigger, AlertDialogContent, AlertDialogHeader, AlertDialogTitle,
  AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction,
} from "@/components/ui/alert-dialog";
import { formatSar } from "@/lib/money";

const routeApi = getRouteApi("/admin/orders/$orderId");

export function OrderDetailScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const canManageOrders = hasPermission(user, PERMISSIONS.ORDERS_MANAGE);
  const { order } = routeApi.useLoaderData();
  const updateStatus = useServerFn(adminUpdateOrderStatus);
  const [next, setNext] = useState("");
  const [saving, setSaving] = useState(false);

  const terminal = isTerminalStatus(order.status);
  const validNext = ORDER_STATUSES.filter((s) => isValidStatusTransition(order.status, s));

  const applyStatus = async (status) => {
    setSaving(true);
    try {
      await updateStatus({ data: { id: order.id, status } });
      toast.success("تم تحديث حالة الطلب");
      router.invalidate();
    } catch (e) {
      toast.error(e?.message || "تعذر التحديث");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        breadcrumbs={[
          { label: "لوحة التحكم", to: "/admin" },
          { label: "الطلبات", to: "/admin/orders" },
          { label: order.code || order.id },
        ]}
        title={order.code || order.id}
        subtitle={order.customerName || "عميل"}
        action={
          <Button variant="outline" asChild className="min-h-[44px]">
            <Link to="/admin/orders"><ArrowRight size={16} /> رجوع للقائمة</Link>
          </Button>
        }
      />

      <div className="flex items-center gap-2 mb-4">
        <StatusBadge status={order.status} />
        <span className="text-xs text-muted-foreground">{new Date(order.created_date).toLocaleDateString("ar")}</span>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
          <p className="font-bold text-sm">عنوان التوصيل</p>
          <p className="text-sm">{order.addressLabel}</p>
          <p className="text-sm text-muted-foreground">{order.addressDetails}</p>
          <p className="text-sm text-muted-foreground">{order.city}</p>
          {order.customerPhone && <p className="text-sm">الهاتف: {order.customerPhone}</p>}
          {order.paymentMethodId && <p className="text-sm text-muted-foreground">طريقة الدفع: {order.paymentMethodId}</p>}
        </div>

        <div className="rounded-2xl border border-border bg-card p-4">
          <p className="font-bold text-sm mb-3">تتبع الحالة</p>
          <ol className="space-y-2">
            {(order.timeline || []).map((t, i) => (
              <li key={i} className="flex items-center gap-2 text-sm">
                <span className={`w-2.5 h-2.5 rounded-full ${t.done ? "bg-action" : "bg-muted-foreground/30"}`} />
                <span className={t.done ? "font-semibold" : "text-muted-foreground"}>{t.label}</span>
                {t.at && <span className="text-xs text-muted-foreground ms-auto">{new Date(t.at).toLocaleDateString("ar")}</span>}
              </li>
            ))}
          </ol>
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-card p-4 mt-4">
        <p className="font-bold text-sm mb-3">المنتجات</p>
        <div className="space-y-2">
          {(order.items || []).map((it, i) => (
            <div key={i} className="flex justify-between text-sm">
              <span className="text-muted-foreground">{it.name} × {it.quantity}</span>
              <span>{formatSar(it.lineTotalHalalas)}</span>
            </div>
          ))}
        </div>
        <div className="border-t border-border pt-2 mt-3 space-y-1 text-sm">
          <div className="flex justify-between"><span className="text-muted-foreground">المجموع الفرعي</span><span>{formatSar(order.subtotalHalalas)}</span></div>
          <div className="flex justify-between"><span className="text-muted-foreground">رسوم التوصيل</span><span>{formatSar(order.deliveryFeeHalalas)}</span></div>
          <div className="flex justify-between font-bold text-base pt-1"><span>الإجمالي</span><span className="text-primary">{formatSar(order.totalHalalas)}</span></div>
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-card p-4 mt-4">
        <p className="font-bold text-sm mb-3">تحديث الحالة</p>
        {!canManageOrders ? (
          <p className="text-sm text-muted-foreground">وضع القراءة فقط: لا تملك صلاحية تعديل حالة الطلبات (orders.manage).</p>
        ) : terminal ? (
          <p className="text-sm text-muted-foreground">الطلب في حالة نهائية ({STATUS_LABELS[order.status]}) ولا يمكن تغييرها.</p>
        ) : (
          <div className="flex flex-col sm:flex-row gap-2">
            <Select value={next} onValueChange={setNext}>
              <SelectTrigger className="sm:w-48"><SelectValue placeholder="اختر الحالة التالية" /></SelectTrigger>
              <SelectContent>
                {validNext.map((s) => (
                  <SelectItem key={s} value={s}>{STATUS_LABELS[s]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button onClick={() => next && applyStatus(next)} disabled={!next || saving} className="min-h-[44px]">
              {saving ? <Loader2 size={16} className="animate-spin" /> : null}
              تطبيق
            </Button>
            {order.status !== "cancelled" && (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="outline" className="min-h-[44px] text-destructive"><XCircle size={16} /> إلغاء الطلب</Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>إلغاء الطلب</AlertDialogTitle>
                    <AlertDialogDescription>سيتم إلغاء الطلب {order.code}. لا يمكن التراجع.</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>تراجع</AlertDialogCancel>
                    <AlertDialogAction onClick={() => applyStatus("cancelled")}>تأكيد الإلغاء</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
