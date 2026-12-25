import { useState } from "react";
import { Link, getRouteApi, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  ArrowRight,
  Banknote,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  PackageCheck,
  Trash2,
  XCircle,
} from "lucide-react";
import {
  adminInspectReturnedOrder,
  adminRecordCodCollection,
  adminUpdateOrderStatus,
} from "@/lib/server-fns";
import { useAuth } from "@/lib/AuthContext";
import { hasAnyPermission, hasPermission, PERMISSIONS } from "@/lib/rbac";
import {
  canApproveReturnRestock,
  isValidStatusTransition,
  isTerminalStatus,
  ORDER_STATUSES,
  RETURN_INSPECTION_LABELS,
} from "@/lib/adminValidation";
import { PageHeader, ReturnInspectionBadge, StatusBadge, STATUS_LABELS } from "@/components/admin/AdminUi";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog, AlertDialogTrigger, AlertDialogContent, AlertDialogHeader, AlertDialogTitle,
  AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction,
} from "@/components/ui/alert-dialog";
import { formatSar } from "@/lib/money";

const routeApi = getRouteApi("/admin/orders/$orderId");

const PAYMENT_STATUS_LABELS = {
  paid: "مدفوع",
  CAPTURED: "مدفوع",
  pending: "بانتظار التحصيل",
  failed: "فشل الدفع",
  refunded: "مسترد",
  needs_review: "يحتاج مراجعة مالية",
};

export function OrderDetailScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const canManageOrders = hasPermission(user, PERMISSIONS.ORDERS_MANAGE);
  const canManageInventory = hasPermission(user, PERMISSIONS.INVENTORY_MANAGE);
  const canCollectCod = hasAnyPermission(user, [
    PERMISSIONS.ORDERS_MANAGE,
    PERMISSIONS.FINANCE_VIEW,
    PERMISSIONS.DELIVERY_MANAGE,
  ]);
  const { order } = routeApi.useLoaderData();
  const updateStatus = useServerFn(adminUpdateOrderStatus);
  const recordCod = useServerFn(adminRecordCodCollection);
  const inspectReturn = useServerFn(adminInspectReturnedOrder);
  const [next, setNext] = useState("");
  const [saving, setSaving] = useState(false);
  const [collectingCod, setCollectingCod] = useState(false);
  const [inspectingReturn, setInspectingReturn] = useState(false);
  const [inspectionNote, setInspectionNote] = useState("");

  const terminal = isTerminalStatus(order.status);
  const validNext = ORDER_STATUSES.filter((s) => isValidStatusTransition(order.status, s));
  const isCodOrder = (order.paymentMethodId || "cash") === "cash";
  const isPaid = order.paymentStatus === "paid" || order.paymentStatus === "CAPTURED";
  const canSettleCodNow =
    canCollectCod &&
    isCodOrder &&
    !isPaid &&
    order.status !== "cancelled" &&
    order.status !== "returned";
  const isReturnedOrder = order.status === "returned";
  const inspectionPending = canApproveReturnRestock({
    ...order,
    returnInspectionStatus: order.returnInspectionStatus || "inspection_pending",
  });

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

  const handleConfirmCodCollection = async () => {
    setCollectingCod(true);
    try {
      await recordCod({
        data: {
          id: order.id,
          collectedAmountHalalas: Number(order.totalHalalas || 0),
        },
      });
      toast.success("تم توثيق تحصيل الدفع عند الاستلام بنجاح");
      router.invalidate();
    } catch (e) {
      toast.error(e?.message || "تعذر توثيق التحصيل");
    } finally {
      setCollectingCod(false);
    }
  };

  const handleReturnInspection = async (decision) => {
    setInspectingReturn(true);
    try {
      await inspectReturn({
        data: {
          id: order.id,
          decision,
          note: inspectionNote.trim() || undefined,
        },
      });
      toast.success(
        decision === "restock_approved"
          ? "تم اعتماد المرتجع وإعادته إلى المخزون القابل للبيع"
          : "تم تسجيل المرتجع كتالف / مستبعد دون إعادته للمخزون",
      );
      setInspectionNote("");
      router.invalidate();
    } catch (e) {
      toast.error(e?.message || "تعذر حفظ قرار فحص المرتجع");
    } finally {
      setInspectingReturn(false);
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

      <div className="flex flex-wrap items-center gap-2 mb-4">
        <StatusBadge status={order.status} />
        {isReturnedOrder && (
          <ReturnInspectionBadge
            inspectionStatus={order.returnInspectionStatus || "inspection_pending"}
          />
        )}
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
            isPaid ? "bg-success-soft text-success" : "bg-warning-soft text-warning"
          }`}
        >
          {isPaid ? <CheckCircle2 size={13} /> : <Banknote size={13} />}
          {PAYMENT_STATUS_LABELS[order.paymentStatus] || order.paymentStatus || "بانتظار التحصيل"}
        </span>
        <span className="text-xs text-muted-foreground">{new Date(order.created_date).toLocaleDateString("ar")}</span>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
          <p className="font-bold text-sm">عنوان التوصيل والدفع</p>
          <p className="text-sm">{order.addressLabel}</p>
          <p className="text-sm text-muted-foreground">{order.addressDetails}</p>
          <p className="text-sm text-muted-foreground">{order.city}</p>
          {order.customerPhone && <p className="text-sm">الهاتف: {order.customerPhone}</p>}
          <div className="border-t border-border pt-2.5 space-y-1 text-xs text-muted-foreground">
            <p>
              طريقة الدفع:{" "}
              <strong className="text-foreground">
                {isCodOrder ? "الدفع عند الاستلام" : order.paymentMethodId}
              </strong>
            </p>
            <p>
              حالة الدفع:{" "}
              <strong className="text-foreground">
                {PAYMENT_STATUS_LABELS[order.paymentStatus] || order.paymentStatus || "بانتظار التحصيل"}
              </strong>
            </p>
            {order.paymentRef && (
              <p dir="ltr" className="text-start font-mono text-[11px]">
                Ref: {order.paymentRef}
              </p>
            )}
            {order.codCollectedAt && (
              <p>
                وقت توثيق التحصيل:{" "}
                <strong className="text-foreground">
                  {new Date(order.codCollectedAt).toLocaleString("ar-SA")}
                </strong>
              </p>
            )}
            {order.codCollectedBy && (
              <p dir="ltr" className="text-start font-mono text-[11px]">
                Collector ID: {order.codCollectedBy}
              </p>
            )}
          </div>
          {canSettleCodNow && (
            <div className="pt-1">
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={collectingCod}
                    className="min-h-[42px] gap-2 border-primary/40 text-primary"
                  >
                    {collectingCod ? (
                      <Loader2 size={15} className="animate-spin" />
                    ) : (
                      <Banknote size={15} />
                    )}
                    توثيق تحصيل المبلغ ({formatSar(order.totalHalalas)})
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>توثيق تحصيل الدفع عند الاستلام</AlertDialogTitle>
                    <AlertDialogDescription>
                      تأكيد استلام مبلغ {formatSar(order.totalHalalas)} للطلب {order.code} وتسجيله
                      كطلب مدفوع في السجل المالي والتدقيقي.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>تراجع</AlertDialogCancel>
                    <AlertDialogAction onClick={handleConfirmCodCollection}>
                      تأكيد التحصيل
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          )}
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

      {isReturnedOrder && (
        <div className="rounded-2xl border border-warning/40 bg-card p-4 mt-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ClipboardCheck size={18} className="text-warning" />
              <p className="font-bold text-sm">مسار فحص جودة المرتجعات الطازجة</p>
            </div>
            <ReturnInspectionBadge
              inspectionStatus={order.returnInspectionStatus || "inspection_pending"}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            لا تُعاد المنتجات الطازجة المرتجعة تلقائياً إلى المخزون القابل للبيع؛ يجب اعتماد مسؤول
            المستودع بعد فحص الصلاحية والسلامة.
          </p>
          {order.returnInspectionStatus &&
            order.returnInspectionStatus !== "inspection_pending" && (
              <div className="rounded-xl bg-muted/40 p-3 text-xs space-y-1">
                <p>
                  القرار:{" "}
                  <strong>
                    {RETURN_INSPECTION_LABELS[order.returnInspectionStatus] ||
                      order.returnInspectionStatus}
                  </strong>
                </p>
                {order.returnInspectedAt && (
                  <p>
                    وقت الفحص: {new Date(order.returnInspectedAt).toLocaleString("ar-SA")}
                  </p>
                )}
                {order.returnInspectionNotes && (
                  <p>ملاحظات الفاحص: {order.returnInspectionNotes}</p>
                )}
              </div>
            )}
          {inspectionPending && canManageInventory && (
            <div className="space-y-2.5 pt-1">
              <Input
                value={inspectionNote}
                onChange={(e) => setInspectionNote(e.target.value)}
                placeholder="ملاحظة مسؤول المخزون حول حالة المنتجات المرتجعة (اختياري)..."
                maxLength={400}
              />
              <div className="flex flex-wrap gap-2">
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button
                      type="button"
                      disabled={inspectingReturn}
                      className="min-h-[42px] gap-1.5"
                    >
                      {inspectingReturn ? (
                        <Loader2 size={15} className="animate-spin" />
                      ) : (
                        <PackageCheck size={15} />
                      )}
                      اعتماد الإرجاع للمخزون القابل للبيع
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>اعتماد إعادة المرتجع للمخزون</AlertDialogTitle>
                      <AlertDialogDescription>
                        سيتم إضافة كميات الطلب {order.code} مجدداً إلى المخزون القابل للبيع وتسجيل
                        حركة مخزنية وتدقيقيّة باسمك. تأكد من سلامة المنتجات الطازجة قبل التأكيد.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>تراجع</AlertDialogCancel>
                      <AlertDialogAction onClick={() => handleReturnInspection("restock_approved")}>
                        اعتماد وإعادة للمخزون
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>

                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={inspectingReturn}
                      className="min-h-[42px] gap-1.5 text-destructive border-destructive/40"
                    >
                      <Trash2 size={15} />
                      تسجيل كتالف / مستبعد
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>تسجيل المرتجع كتالف / مستبعد</AlertDialogTitle>
                      <AlertDialogDescription>
                        سيُغلق فحص المرتجع للطلب {order.code} كتالف ولن تُضاف أي كمية إلى المخزون
                        المتاح للبيع.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>تراجع</AlertDialogCancel>
                      <AlertDialogAction onClick={() => handleReturnInspection("damaged")}>
                        تأكيد الإتلاف / الاستبعاد
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            </div>
          )}
          {inspectionPending && !canManageInventory && (
            <p className="text-xs text-muted-foreground">
              بانتظار مراجعة مسؤول المستودع (صلاحية inventory.manage).
            </p>
          )}
        </div>
      )}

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
                    <AlertDialogDescription>سيتم إلغاء الطلب {order.code} واستعادة المخزون إذا تم خصمه مسبقاً.</AlertDialogDescription>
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
