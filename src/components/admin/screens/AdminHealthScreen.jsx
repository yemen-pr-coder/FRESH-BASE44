import { useCallback, useState } from "react";
import { getRouteApi, useRouter } from "@tanstack/react-router";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CreditCard,
  Database,
  RefreshCw,
} from "lucide-react";
import { PageHeader } from "@/components/admin/AdminUi";
import { Button } from "@/components/ui/button";

const routeApi = getRouteApi("/admin/health");

const STATUS_BADGE = {
  healthy: {
    label: "يعمل بكفاءة",
    classes: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30",
    Icon: CheckCircle2,
  },
  ok: {
    label: "ok — يعمل بكفاءة",
    classes: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30",
    Icon: CheckCircle2,
  },
  degraded: {
    label: "وضع احتياطي",
    classes: "bg-amber-500/15 text-amber-700 border-amber-500/30",
    Icon: AlertTriangle,
  },
  not_configured: {
    label: "not_configured — غير مهيأ",
    classes: "bg-amber-500/15 text-amber-700 border-amber-500/30",
    Icon: AlertTriangle,
  },
  standby: {
    label: "قيد التوثيق (KYC)",
    classes: "bg-sky-500/15 text-sky-700 border-sky-500/30",
    Icon: Activity,
  },
  unhealthy: {
    label: "يتطلب تدخلاً",
    classes: "bg-destructive/15 text-destructive border-destructive/30",
    Icon: AlertTriangle,
  },
  error: {
    label: "error — يتطلب تدخلاً",
    classes: "bg-destructive/15 text-destructive border-destructive/30",
    Icon: AlertTriangle,
  },
};

function HealthCard({ title, icon: CardIcon, status, message, details }) {
  const badge = STATUS_BADGE[status] || STATUS_BADGE.degraded;
  const BadgeIcon = badge.Icon;

  return (
    <section className="rounded-2xl border border-border bg-card p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary grid place-items-center shrink-0">
            <CardIcon size={20} aria-hidden="true" />
          </div>
          <h2 className="font-heading text-base font-bold text-foreground">{title}</h2>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${badge.classes}`}
        >
          <BadgeIcon size={14} aria-hidden="true" />
          {badge.label}
        </span>
      </div>

      <p className="text-sm text-muted-foreground leading-relaxed">{message}</p>

      <dl className="divide-y divide-border rounded-xl border border-border bg-muted/30 text-xs">
        {details.map(([label, value]) => (
          <div key={label} className="flex items-center justify-between gap-3 px-3 py-2">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-semibold text-foreground tabular-nums" dir="ltr">
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function AdminHealthScreen() {
  const router = useRouter();
  const { health } = routeApi.useLoaderData();
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await router.invalidate();
    } finally {
      setRefreshing(false);
    }
  }, [router]);

  const overallBanner =
    health.overall === "healthy"
      ? {
          label: "جميع الأنظمة الحيوية متصلة وتعمل بشكل طبيعي",
          classes: "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300",
        }
      : health.overall === "incident"
        ? {
            label: "يوجد عطل في أحد المكوّنات الأساسية — راجع التفاصيل أدناه",
            classes: "border-destructive/40 bg-destructive/10 text-destructive",
          }
        : {
            label: "النظام يعمل في الوضع الاحتياطي لبعض الخدمات",
            classes: "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300",
          };

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: "لوحة التحكم", to: "/admin" }, { label: "صحة النظام" }]}
        title="صحة النظام والخدمات (Health)"
        subtitle="مراقبة مباشرة لحالة قاعدة البيانات وتخزين الوسائط وبوابة الدفع"
        action={
          <Button
            type="button"
            variant="outline"
            onClick={handleRefresh}
            disabled={refreshing}
            className="gap-2 min-h-[44px]"
          >
            <RefreshCw size={16} className={refreshing ? "animate-spin" : ""} aria-hidden="true" />
            تحديث الفحص
          </Button>
        }
      />

      <div className={`rounded-2xl border px-4 py-3 text-sm font-semibold flex flex-wrap items-center justify-between gap-2 ${overallBanner.classes}`}>
        <span>{overallBanner.label}</span>
        <span className="text-xs opacity-80 tabular-nums" dir="ltr">
          Checked: {new Date(health.checkedAt).toLocaleString("ar-SA")}
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <HealthCard
          title="قاعدة البيانات (PostgreSQL)"
          icon={Database}
          status={health.database.status}
          message={health.database.message}
          details={[
            ["الوضع", health.database.mode],
            ["DATABASE_URL", health.database.configured ? "مهيأ" : "غير معيّن"],
            ["Rate Limiter", health.database.rateLimiterMode || "memory_fallback"],
            [
              "Migration 0005",
              health.database.orderLifecycleMigrationReady ? "مطبّق" : "قيد الانتظار",
            ],
            [
              "زمن الاستجابة",
              typeof health.database.latencyMs === "number"
                ? `${health.database.latencyMs} ms`
                : "—",
            ],
          ]}
        />

        <HealthCard
          title="تخزين الصور (Supabase Storage)"
          icon={Cloud}
          status={health.storage.status}
          message={health.storage.message}
          details={[
            ["المزوّد", health.storage.provider],
            ["الحالة", health.storage.status],
            ["SUPABASE_URL", health.storage.urlConfigured ? "مهيأ" : "غير معيّن"],
            ["SERVICE_ROLE_KEY", health.storage.credentialsConfigured ? "مهيأ" : "غير معيّن"],
            ["SUPABASE_STORAGE_BUCKET", health.storage.bucket || "غير معيّن"],
            [
              "زمن الاستجابة",
              typeof health.storage.latencyMs === "number"
                ? `${health.storage.latencyMs} ms`
                : "—",
            ],
          ]}
        />

        <HealthCard
          title="بوابة الدفع الإلكتروني"
          icon={CreditCard}
          status={health.payment.status}
          message={health.payment.message}
          details={[
            ["المزوّد المختار", health.payment.provider],
            ["PAYMENT_ENABLED", health.payment.enabled ? "true" : "false"],
            ["المفتاح السري", health.payment.credentialsConfigured ? "مهيأ" : "غير معيّن"],
            ["Webhook Secret", health.payment.webhookSecretConfigured ? "مهيأ" : "غير معيّن"],
          ]}
        />
      </div>
    </div>
  );
}
