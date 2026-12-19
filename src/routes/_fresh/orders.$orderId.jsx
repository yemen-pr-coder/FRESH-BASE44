import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Package, MapPin, Loader2, RefreshCw, AlertCircle } from "lucide-react";
import { useOrders } from "@/lib/ordersContext";
import { useAuth } from "@/lib/AuthContext";
import { formatSar } from "@/lib/money";
import { formatDateTime } from "@/lib/dates";
import { SubHeader } from "@/components/fresh/SubHeader";
import { OrderTimeline } from "@/components/fresh/OrderTimeline";
import { StatusPill } from "@/components/fresh/StatusPill";
import { EmptyState } from "@/components/fresh/EmptyState";

export const Route = createFileRoute("/_fresh/orders/$orderId")({
  ssr: false,
  head: () => ({ meta: [{ title: "FRESH — تفاصيل الطلب" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: OrderDetailsScreen,
});

function OrderDetailsScreen() {
  const { orderId } = Route.useParams();
  const { getById, fetchOrderDetail, lookupGuestOrder } = useOrders();
  const { isLoadingAuth } = useAuth();

  const cachedOrder = getById(orderId);
  const [order, setOrder] = useState(cachedOrder || null);
  const [loading, setLoading] = useState(true);
  const [phone, setPhone] = useState("");
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyError, setVerifyError] = useState("");

  useEffect(() => {
    setOrder(cachedOrder || null);
  }, [cachedOrder]);

  useEffect(() => {
    if (isLoadingAuth) return;
    let active = true;
    setLoading(true);
    fetchOrderDetail(orderId)
      .then((live) => {
        if (!active) return;
        if (live) setOrder(live);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [orderId, isLoadingAuth, fetchOrderDetail]);

  const handleRefresh = async () => {
    setLoading(true);
    const live = await fetchOrderDetail(orderId);
    if (live) setOrder(live);
    setLoading(false);
  };

  const handlePhoneVerify = async (e) => {
    e.preventDefault();
    setVerifyError("");
    const cleanPhone = phone.trim();
    if (!/^05\d{8}$/.test(cleanPhone)) {
      setVerifyError("أدخل رقم الجوال السعودي المسجّل بالطلب (05XXXXXXXX)");
      return;
    }
    setVerifyBusy(true);
    try {
      const found = await lookupGuestOrder(orderId, cleanPhone);
      if (!found) {
        setVerifyError("لم يتم التحقق من الطلب — تأكد من رمز الطلب ورقم الجوال");
        return;
      }
      setOrder(found);
    } catch (err) {
      setVerifyError(err?.message || "تعذر التحقق من الطلب حالياً");
    } finally {
      setVerifyBusy(false);
    }
  };

  if (loading && !order) {
    return (
      <div>
        <SubHeader title="تفاصيل الطلب" />
        <div className="px-4 pt-6 flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 size={18} className="animate-spin" aria-hidden="true" />
          جارٍ جلب أحدث بيانات الطلب...
        </div>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="pb-8">
        <SubHeader title={`تتبع الطلب ${orderId}`} />
        <div className="px-4 pt-4 max-w-md mx-auto space-y-4">
          <EmptyState
            icon={Package}
            title="مطلوب التحقق لعرض الطلب"
            message="أدخل رقم الجوال المسجّل عند إنشاء الطلب لعرض التفاصيل والحالة المباشرة."
          />
          <form onSubmit={handlePhoneVerify} className="fresh-card p-4 space-y-3">
            <label className="block space-y-1.5">
              <span className="text-xs font-bold">رقم الجوال السعودي *</span>
              <input
                type="tel"
                dir="ltr"
                inputMode="numeric"
                maxLength={10}
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/[^\d]/g, "").slice(0, 10))}
                placeholder="05XXXXXXXX"
                className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm tabular-nums focus:border-action focus:outline-none focus:ring-2 focus:ring-action/20"
              />
            </label>
            {verifyError && (
              <p role="alert" className="text-xs text-destructive font-medium">
                {verifyError}
              </p>
            )}
            <button
              type="submit"
              disabled={verifyBusy}
              className="h-11 w-full rounded-xl bg-action text-action-foreground text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {verifyBusy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : null}
              عرض تفاصيل الطلب
            </button>
          </form>
          <Link to="/orders" className="block text-center text-sm text-action font-semibold">
            العودة لطلباتي
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="pb-10">
      <SubHeader
        title={`طلب ${order.code || order.id}`}
        action={
          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={loading}
            aria-label="تحديث حالة الطلب"
            className="flex min-h-[44px] items-center gap-1.5 rounded-pill px-3 text-xs font-bold text-action transition hover:bg-action/10 disabled:opacity-50"
          >
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} aria-hidden="true" />
            تحديث
          </button>
        }
      />

      <div className="px-4 space-y-4 pt-2">
        <div className="flex items-center justify-between gap-2">
          <StatusPill status={order.status} />
          <span className="text-xs text-muted-foreground">
            {formatDateTime(order.created_date)}
          </span>
        </div>

        {(order.substitutionNotes || order.finalWeightKg != null) && (
          <div className="rounded-2xl border border-action/30 bg-action/5 p-3.5 flex items-start gap-2.5 text-xs">
            <AlertCircle size={17} className="text-action shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-bold text-foreground">تحديثات التجهيز والوزن</p>
              {order.finalWeightKg != null && (
                <p className="text-muted-foreground">
                  الوزن النهائي الفعلي: <span className="font-semibold tabular-nums">{order.finalWeightKg} كجم</span>
                </p>
              )}
              {order.substitutionNotes && (
                <p className="text-muted-foreground">{order.substitutionNotes}</p>
              )}
            </div>
          </div>
        )}

        {(order.addressDetails || order.customerName || order.notes) && (
          <div className="bg-card border border-border rounded-2xl p-4 space-y-1.5">
            <p className="font-bold text-sm flex items-center gap-1.5">
              <MapPin size={16} className="text-action shrink-0" aria-hidden="true" />
              بيانات التوصيل
            </p>
            {(order.customerName || order.customerPhone) && (
              <p className="text-sm font-medium">
                {order.customerName}
                {order.customerPhone ? (
                  <>
                    {" · "}
                    <span dir="ltr" className="tabular-nums text-muted-foreground">
                      {order.customerPhone}
                    </span>
                  </>
                ) : null}
              </p>
            )}
            {(order.addressDetails || order.city) && (
              <p className="text-xs text-muted-foreground">
                {[order.addressDetails, order.city].filter(Boolean).join("، ")}
              </p>
            )}
            {order.notes && <p className="text-xs text-muted-foreground">{order.notes}</p>}
          </div>
        )}

        <div className="bg-card border border-border rounded-2xl p-4 space-y-2.5 select-text">
          <p className="font-bold text-sm">المنتجات</p>
          {(order.items || []).map((it, i) => (
            <div key={it.id || it.productId || i} className="flex justify-between gap-2 text-sm">
              <span className="text-muted-foreground min-w-0 truncate">
                {it.name} × <span className="tabular-nums">{it.quantity}</span>
                {it.unitLabel ? ` (${it.unitLabel})` : ""}
              </span>
              <span className="tabular-nums shrink-0">{formatSar(it.lineTotalHalalas)}</span>
            </div>
          ))}

          <div className="border-t border-border pt-2.5 space-y-1.5 text-sm">
            {order.subtotalHalalas > 0 && (
              <div className="flex justify-between text-muted-foreground">
                <span>المجموع الفرعي</span>
                <span className="tabular-nums">{formatSar(order.subtotalHalalas)}</span>
              </div>
            )}
            <div className="flex justify-between text-muted-foreground">
              <span>رسوم التوصيل</span>
              <span className="tabular-nums">
                {order.deliveryFeeHalalas > 0 ? formatSar(order.deliveryFeeHalalas) : "مجاني"}
              </span>
            </div>
            {order.taxAmountHalalas > 0 && (
              <div className="flex justify-between text-muted-foreground">
                <span>ضريبة القيمة المضافة</span>
                <span className="tabular-nums">{formatSar(order.taxAmountHalalas)}</span>
              </div>
            )}
            <div className="flex justify-between font-bold text-base pt-1 border-t border-border/60">
              <span>الإجمالي</span>
              <span className="text-primary tabular-nums">{formatSar(order.totalHalalas)}</span>
            </div>
          </div>
        </div>

        <div className="bg-card border border-border rounded-2xl p-4">
          <p className="font-bold text-sm mb-3">حالة الطلب</p>
          <OrderTimeline timeline={order.timeline} />
        </div>

        <Link to="/orders" className="block text-center text-sm text-action font-semibold">
          العودة لطلباتي
        </Link>
      </div>
    </div>
  );
}