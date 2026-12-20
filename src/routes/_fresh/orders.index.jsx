import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Package, Search, RefreshCw, Loader2 } from "lucide-react";
import { useOrders } from "@/lib/ordersContext";
import { useAuth } from "@/lib/AuthContext";
import { formatSar } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { SubHeader } from "@/components/fresh/SubHeader";
import { EmptyState } from "@/components/fresh/EmptyState";
import { StatusPill } from "@/components/fresh/StatusPill";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import { RefreshIndicator } from "@/components/fresh/RefreshIndicator";

export const Route = createFileRoute("/_fresh/orders/")({
  ssr: false,
  head: () => ({ meta: [{ title: "FRESH — طلباتي" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: OrdersScreen,
});

function OrdersScreen() {
  const { orders, loading, error, refreshOrders, ensureOrdersLoaded, lookupGuestOrder } = useOrders();
  const { isAuthenticated, isLoadingAuth } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    void ensureOrdersLoaded();
  }, [ensureOrdersLoaded]);

  const [lookupCode, setLookupCode] = useState("");
  const [lookupPhone, setLookupPhone] = useState("");
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupError, setLookupError] = useState("");

  const { pull, refreshing } = usePullToRefresh(async () => {
    await refreshOrders();
  });

  const handleLookup = async (e) => {
    e.preventDefault();
    setLookupError("");
    const cleanCode = lookupCode.trim().toUpperCase();
    const cleanPhone = lookupPhone.trim();
    if (!cleanCode) {
      setLookupError("أدخل رمز الطلب (مثال: FRESH-A1B2C3)");
      return;
    }
    if (!/^05\d{8}$/.test(cleanPhone)) {
      setLookupError("أدخل رقم الجوال السعودي المسجّل بالطلب (05XXXXXXXX)");
      return;
    }
    setLookupBusy(true);
    try {
      const found = await lookupGuestOrder(cleanCode, cleanPhone);
      if (!found) {
        setLookupError("لم يُعثر على طلب مطابق لرمز الطلب ورقم الجوال");
        return;
      }
      setLookupCode("");
      setLookupPhone("");
      navigate({ to: "/orders/$orderId", params: { orderId: found.code || found.id } });
    } catch (err) {
      setLookupError(err?.message || "تعذر البحث عن الطلب حالياً");
    } finally {
      setLookupBusy(false);
    }
  };

  return (
    <div className="pb-8">
      <SubHeader
        title="طلباتي"
        action={
          <button
            type="button"
            onClick={() => void refreshOrders()}
            disabled={loading || refreshing}
            aria-label="تحديث حالات الطلبات"
            className="flex min-h-[44px] items-center gap-1.5 rounded-pill px-3 text-xs font-bold text-action transition hover:bg-action/10 disabled:opacity-50"
          >
            <RefreshCw size={15} className={loading || refreshing ? "animate-spin" : ""} aria-hidden="true" />
            تحديث
          </button>
        }
      />
      <RefreshIndicator pull={pull} refreshing={refreshing} />

      <div className="px-4 pt-2 space-y-4">
        <form onSubmit={handleLookup} className="fresh-card p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Search size={17} className="text-action shrink-0" aria-hidden="true" />
            <div>
              <p className="text-sm font-bold">تتبّع طلب برمز الطلب</p>
              <p className="text-2xs text-muted-foreground">
                لضيوف المتجر أو المتابعة من جهاز آخر
              </p>
            </div>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <input
              type="text"
              dir="ltr"
              value={lookupCode}
              onChange={(e) => setLookupCode(e.target.value.toUpperCase())}
              placeholder="FRESH-XXXXXX"
              aria-label="رمز الطلب"
              className="h-11 rounded-xl border border-input bg-background px-3 text-sm tabular-nums focus:border-action focus:outline-none focus:ring-2 focus:ring-action/20"
            />
            <input
              type="tel"
              dir="ltr"
              inputMode="numeric"
              maxLength={10}
              value={lookupPhone}
              onChange={(e) => setLookupPhone(e.target.value.replace(/[^\d]/g, "").slice(0, 10))}
              placeholder="05XXXXXXXX"
              aria-label="رقم الجوال السعودي"
              className="h-11 rounded-xl border border-input bg-background px-3 text-sm tabular-nums focus:border-action focus:outline-none focus:ring-2 focus:ring-action/20"
            />
          </div>

          {lookupError && (
            <p role="alert" className="text-xs font-medium text-destructive">
              {lookupError}
            </p>
          )}

          <button
            type="submit"
            disabled={lookupBusy}
            className="h-11 w-full rounded-xl bg-action text-action-foreground text-sm font-bold flex items-center justify-center gap-2 transition hover:bg-action-hover disabled:opacity-60"
          >
            {lookupBusy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : null}
            بحث وتتبع الطلب
          </button>
        </form>

        {error && (
          <p role="alert" className="text-xs font-medium text-destructive px-1">
            {error}
          </p>
        )}

        {(isLoadingAuth || (loading && orders.length === 0)) ? (
          <div className="space-y-3" aria-busy="true">
            {[0, 1].map((idx) => (
              <div key={idx} className="bg-card border border-border rounded-2xl p-4 space-y-2 animate-pulse">
                <div className="flex justify-between">
                  <div className="h-4 w-28 rounded bg-secondary" />
                  <div className="h-5 w-16 rounded-pill bg-secondary" />
                </div>
                <div className="h-3 w-40 rounded bg-secondary" />
                <div className="h-4 w-20 rounded bg-secondary" />
              </div>
            ))}
          </div>
        ) : orders.length === 0 ? (
          <EmptyState
            icon={Package}
            title="لا توجد طلبات مسجلة حالياً"
            message={
              isAuthenticated
                ? "ستظهر طلباتك هنا فور إتمام أول طلب من المتجر."
                : "سجّل دخولك لعرض سجل طلباتك، أو ابحث أعلاه برمز الطلب ورقم الجوال."
            }
            action={
              <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                <Link
                  to="/"
                  className="bg-action text-action-foreground rounded-2xl px-6 h-11 inline-grid place-items-center font-bold"
                >
                  تصفح المنتجات
                </Link>
                {!isAuthenticated && (
                  <Link
                    to="/login"
                    search={{ returnTo: "/orders" }}
                    className="border border-border rounded-2xl px-5 h-11 inline-grid place-items-center text-sm font-semibold"
                  >
                    تسجيل الدخول
                  </Link>
                )}
              </div>
            }
          />
        ) : (
          <div className="space-y-3">
            {orders.map((o) => {
              const orderKey = o.code || o.id;
              return (
                <Link
                  key={o.id || o.code}
                  to="/orders/$orderId"
                  params={{ orderId: orderKey }}
                  className="block bg-card border border-border rounded-2xl p-4 active:scale-[0.99] transition hover:border-action/40"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm tabular-nums">{o.code || o.id}</span>
                    <StatusPill status={o.status} />
                  </div>
                  <p className="text-xs text-muted-foreground mt-1.5">
                    {formatDate(o.created_date)} · {o.items?.length ?? 0} منتجات
                    {o.city ? ` · ${o.city}` : ""}
                  </p>
                  <div className="flex items-center justify-between mt-2.5 pt-2 border-t border-border/60">
                    <span className="text-xs text-muted-foreground">عرض التفاصيل</span>
                    <span className="font-bold text-primary text-sm tabular-nums">
                      {formatSar(o.totalHalalas)}
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}