import { useState } from "react";
import { getRouteApi } from "@tanstack/react-router";
import { History, Filter, RotateCcw } from "lucide-react";
import { AdminPagination, PageHeader } from "@/components/admin/AdminUi";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const routeApi = getRouteApi("/admin/audit-logs");

export function AuditLogsScreen() {
  const { logsPage, users = [] } = routeApi.useLoaderData();
  const search = routeApi.useSearch();
  const navigate = routeApi.useNavigate();

  const [dateFrom, setDateFrom] = useState(search.dateFrom || "");
  const [dateTo, setDateTo] = useState(search.dateTo || "");

  const items = logsPage?.items || [];
  const filters = logsPage?.filters || { entities: [], actions: [] };

  const updateFilter = (patch) => {
    navigate({
      search: (prev) => ({
        page: patch.page ?? 1,
        entity: patch.entity ?? prev.entity ?? "all",
        action: patch.action ?? prev.action ?? "all",
        userId: patch.userId ?? prev.userId ?? "all",
        dateFrom: patch.dateFrom !== undefined ? patch.dateFrom : prev.dateFrom ?? "",
        dateTo: patch.dateTo !== undefined ? patch.dateTo : prev.dateTo ?? "",
      }),
    });
  };

  const resetFilters = () => {
    setDateFrom("");
    setDateTo("");
    navigate({
      search: () => ({
        page: 1,
        entity: "all",
        action: "all",
        userId: "all",
        dateFrom: "",
        dateTo: "",
      }),
    });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        breadcrumbs={[{ label: "لوحة التحكم", to: "/admin" }, { label: "سجل النشاط" }]}
        title="سجل النشاط والتدقيق (Audit Logs)"
        subtitle={`${logsPage?.total || 0} سجل إجمالاً`}
      />

      <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold">
            <Filter size={15} className="text-primary" />
            <span>تصفية السجلات</span>
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={resetFilters} className="gap-1 text-xs">
            <RotateCcw size={13} /> إعادة ضبط
          </Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <Select value={search.entity || "all"} onValueChange={(v) => updateFilter({ entity: v })}>
            <SelectTrigger><SelectValue placeholder="الكيان" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">كل الكيانات</SelectItem>
              {filters.entities.map((e) => (
                <SelectItem key={e} value={e}>{e}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={search.action || "all"} onValueChange={(v) => updateFilter({ action: v })}>
            <SelectTrigger><SelectValue placeholder="الإجراء" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">كل الإجراءات</SelectItem>
              {filters.actions.map((a) => (
                <SelectItem key={a} value={a}>{a}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={search.userId || "all"} onValueChange={(v) => updateFilter({ userId: v })}>
            <SelectTrigger><SelectValue placeholder="المستخدم" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">كل المستخدمين</SelectItem>
              {users.map((u) => (
                <SelectItem key={u.id} value={u.id}>{u.email}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              updateFilter({ dateFrom: e.target.value });
            }}
            aria-label="من تاريخ"
          />

          <Input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              updateFilter({ dateTo: e.target.value });
            }}
            aria-label="إلى تاريخ"
          />
        </div>
      </div>

      {items.length === 0 ? (
        <div className="text-center py-16 border border-dashed border-border rounded-2xl space-y-2">
          <History className="mx-auto text-muted-foreground" size={32} />
          <p className="text-sm text-muted-foreground">لا توجد سجلات نشاط مطابقة للفلاتر.</p>
        </div>
      ) : (
        <>
          {/* Mobile cards */}
          <div className="space-y-2.5 md:hidden">
            {items.map((log) => (
              <div key={log.id} className="rounded-2xl border border-border bg-card p-4 space-y-1.5 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-primary text-xs" dir="ltr">{log.action}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {new Date(log.createdAt).toLocaleString("ar-SA", { dateStyle: "short", timeStyle: "short" })}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground" dir="ltr">
                  {log.entity} · {log.entityId}
                </p>
                <p className="text-xs" dir="ltr">{log.userEmail || "النظام"}</p>
              </div>
            ))}
          </div>

          {/* Desktop 14px table */}
          <div className="hidden md:block overflow-x-auto rounded-2xl border border-border bg-card">
            <table className="w-full text-[14px]">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="text-start font-semibold p-3">التاريخ والوقت</th>
                  <th className="text-start font-semibold p-3">المستخدم</th>
                  <th className="text-start font-semibold p-3">الإجراء</th>
                  <th className="text-start font-semibold p-3">الكيان</th>
                  <th className="text-start font-semibold p-3">التفاصيل</th>
                </tr>
              </thead>
              <tbody>
                {items.map((log) => {
                  const preview = log.newValues || log.oldValues;
                  return (
                    <tr key={log.id} className="border-t border-border align-top">
                      <td className="p-3 text-xs text-muted-foreground whitespace-nowrap tabular-nums">
                        {new Date(log.createdAt).toLocaleString("ar-SA", { dateStyle: "short", timeStyle: "short" })}
                      </td>
                      <td className="p-3 text-xs" dir="ltr">
                        {log.userEmail || "النظام"}
                      </td>
                      <td className="p-3">
                        <span className="inline-block rounded-lg bg-secondary px-2 py-0.5 text-xs font-bold text-secondary-foreground" dir="ltr">
                          {log.action}
                        </span>
                      </td>
                      <td className="p-3 text-xs" dir="ltr">
                        <span className="font-semibold">{log.entity}</span>
                        <span className="block text-[11px] text-muted-foreground truncate max-w-[160px]">
                          {log.entityId}
                        </span>
                      </td>
                      <td className="p-3 text-xs text-muted-foreground max-w-xs">
                        {preview ? (
                          <code className="block truncate rounded bg-muted px-2 py-1 text-[11px]" dir="ltr">
                            {JSON.stringify(preview)}
                          </code>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <AdminPagination
            page={logsPage?.page || 1}
            totalPages={logsPage?.totalPages || 1}
            total={logsPage?.total || 0}
            onPageChange={(nextPage) => updateFilter({ page: nextPage })}
          />
        </>
      )}
    </div>
  );
}
