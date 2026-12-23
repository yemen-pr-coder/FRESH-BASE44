import { useMemo, useState } from "react";
import { getRouteApi, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ShieldCheck, UserPlus, Trash2, History, Search, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  adminCreateUser,
  adminDeleteUser,
  adminGetUserAuditLogs,
  adminUpdateUserRole,
} from "@/lib/server-fns";
import { ALL_ROLES, ENTERPRISE_ADMIN_ROLES, ROLE_LABELS, ROLE_PERMISSIONS } from "@/lib/rbac";
import { AdminPagination, PageHeader } from "@/components/admin/AdminUi";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogTrigger, AlertDialogContent, AlertDialogHeader, AlertDialogTitle,
  AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction,
} from "@/components/ui/alert-dialog";
import { useAuth } from "@/lib/AuthContext";

const routeApi = getRouteApi("/admin/users");
const PAGE_SIZE = 12;

export function UsersRbacScreen() {
  const router = useRouter();
  const { user: currentUser } = useAuth();
  const { users } = routeApi.useLoaderData();
  const updateRoleFn = useServerFn(adminUpdateUserRole);
  const createUserFn = useServerFn(adminCreateUser);
  const deleteUserFn = useServerFn(adminDeleteUser);
  const getUserLogsFn = useServerFn(adminGetUserAuditLogs);

  const [busyId, setBusyId] = useState("");
  const [creating, setCreating] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState("viewer");
  const [q, setQ] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [page, setPage] = useState(1);

  const [logsDialogUser, setLogsDialogUser] = useState(null);
  const [logsLoading, setLogsLoading] = useState(false);
  const [userLogs, setUserLogs] = useState([]);

  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    return users.filter((u) => {
      if (t && !String(u.email || "").toLowerCase().includes(t)) return false;
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      return true;
    });
  }, [users, q, roleFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = useMemo(
    () => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filtered, safePage],
  );

  const changeRole = async (id, role, isActive) => {
    setBusyId(id);
    try {
      await updateRoleFn({
        data: {
          id,
          role,
          ...(typeof isActive === "boolean" ? { isActive } : {}),
        },
      });
      toast.success(
        typeof isActive === "boolean"
          ? isActive
            ? "تم تفعيل الحساب"
            : "تم تعطيل الحساب وإبطال الجلسة"
          : `تم تحديث الدور إلى ${ROLE_LABELS[role] || role}`,
      );
      router.invalidate();
    } catch (err) {
      toast.error(err?.message || "تعذر تحديث بيانات المستخدم");
    } finally {
      setBusyId("");
    }
  };

  const handleCreateUser = async (event) => {
    event.preventDefault();
    if (!newEmail.trim() || newPassword.length < 8) {
      toast.error("أدخل بريداً صحيحاً وكلمة مرور من 8 أحرف على الأقل");
      return;
    }
    setCreating(true);
    try {
      await createUserFn({
        data: { email: newEmail.trim(), password: newPassword, role: newRole },
      });
      toast.success(`تم إنشاء المستخدم بدور ${ROLE_LABELS[newRole] || newRole}`);
      setNewEmail("");
      setNewPassword("");
      setNewRole("viewer");
      router.invalidate();
    } catch (err) {
      toast.error(err?.message || "تعذر إنشاء المستخدم");
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteUser = async (id) => {
    setBusyId(id);
    try {
      await deleteUserFn({ data: { id } });
      toast.success("تم حذف المستخدم");
      router.invalidate();
    } catch (err) {
      toast.error(err?.message || "تعذر حذف المستخدم");
    } finally {
      setBusyId("");
    }
  };

  const openUserLogs = async (targetUser) => {
    setLogsDialogUser(targetUser);
    setLogsLoading(true);
    setUserLogs([]);
    try {
      const items = await getUserLogsFn({ data: { id: targetUser.id } });
      setUserLogs(Array.isArray(items) ? items : []);
    } catch (err) {
      toast.error(err?.message || "تعذر تحميل سجل النشاط");
    } finally {
      setLogsLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: "لوحة التحكم", to: "/admin" }, { label: "الصلاحيات" }]}
        title="المستخدمون والصلاحيات (RBAC)"
        subtitle="إدارة الأدوار التشغيلية وحالة الحسابات وسجل النشاط لفريق المتجر"
      />

      <form
        onSubmit={handleCreateUser}
        className="rounded-2xl border border-border bg-card p-4 space-y-3"
      >
        <div className="flex items-center gap-2 text-sm font-bold">
          <UserPlus size={16} className="text-primary" aria-hidden="true" />
          <span>إضافة مستخدم جديد</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Input
            type="email"
            dir="ltr"
            required
            placeholder="user@fresh.sa"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            disabled={creating}
          />
          <Input
            type="password"
            dir="ltr"
            required
            minLength={8}
            placeholder="كلمة مرور (8+ أحرف)"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            disabled={creating}
          />
          <Select value={newRole} disabled={creating} onValueChange={setNewRole}>
            <SelectTrigger className="min-h-[40px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ALL_ROLES.map((r) => (
                <SelectItem key={r} value={r}>
                  {ROLE_LABELS[r] || r}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button type="submit" disabled={creating} className="min-h-[40px]">
            {creating ? "جارٍ الإنشاء..." : "إنشاء المستخدم"}
          </Button>
        </div>
      </form>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {ENTERPRISE_ADMIN_ROLES.map((role) => (
          <div key={role} className="rounded-2xl border border-border bg-card p-4 space-y-2">
            <div className="flex items-center gap-2">
              <ShieldCheck size={16} className="text-primary" aria-hidden="true" />
              <p className="font-bold text-sm">{ROLE_LABELS[role]}</p>
            </div>
            <p className="text-2xs text-muted-foreground" dir="ltr">
              {(ROLE_PERMISSIONS[role] || []).join(" · ")}
            </p>
          </div>
        ))}
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="absolute top-1/2 -translate-y-1/2 start-3 text-muted-foreground" size={16} />
          <Input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder="ابحث بالبريد الإلكتروني..."
            className="ps-9"
          />
        </div>
        <Select
          value={roleFilter}
          onValueChange={(v) => {
            setRoleFilter(v);
            setPage(1);
          }}
        >
          <SelectTrigger className="sm:w-48"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل الأدوار</SelectItem>
            {ALL_ROLES.map((r) => (
              <SelectItem key={r} value={r}>{ROLE_LABELS[r] || r}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Mobile cards */}
      <div className="space-y-3 md:hidden">
        {paged.map((u) => {
          const isActive = u.isActive !== false;
          const isSelf = currentUser?.id === u.id;
          return (
            <div key={u.id} className="rounded-2xl border border-border bg-card p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-sm truncate" dir="ltr">{u.email}</p>
                <span className={`text-xs font-semibold ${isActive ? "text-emerald-700" : "text-destructive"}`}>
                  {isActive ? "نشط" : "معطّل"}
                </span>
              </div>
              <div className="space-y-2">
                <Select
                  value={u.role}
                  disabled={busyId === u.id}
                  onValueChange={(val) => changeRole(u.id, val)}
                >
                  <SelectTrigger className="min-h-[40px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ALL_ROLES.map((r) => (
                      <SelectItem key={r} value={r}>{ROLE_LABELS[r] || r}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => openUserLogs(u)}
                    className="gap-1 min-h-[38px]"
                  >
                    <History size={14} /> السجل
                  </Button>
                  <Button
                    type="button"
                    variant={isActive ? "outline" : "default"}
                    size="sm"
                    disabled={busyId === u.id || isSelf}
                    onClick={() => changeRole(u.id, u.role, !isActive)}
                    className="min-h-[38px]"
                  >
                    {isActive ? "تعطيل" : "تفعيل"}
                  </Button>
                  {!isSelf && (
                    <DeleteUserConfirm email={u.email} onConfirm={() => handleDeleteUser(u.id)} />
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Desktop 14px table */}
      <div className="hidden md:block overflow-x-auto rounded-2xl border border-border bg-card">
        <table className="w-full text-[14px]">
          <thead className="bg-muted/50 text-muted-foreground">
            <tr>
              <th className="text-start font-semibold p-3">البريد الإلكتروني</th>
              <th className="text-start font-semibold p-3">الدور</th>
              <th className="text-start font-semibold p-3">الحالة</th>
              <th className="text-start font-semibold p-3">تعديل الدور</th>
              <th className="text-start font-semibold p-3">إجراءات</th>
            </tr>
          </thead>
          <tbody>
            {paged.map((u) => {
              const isActive = u.isActive !== false;
              const isSelf = currentUser?.id === u.id;
              return (
                <tr key={u.id} className="border-t border-border">
                  <td className="p-3 font-medium" dir="ltr">{u.email}</td>
                  <td className="p-3 text-xs font-semibold text-primary">
                    {ROLE_LABELS[u.role] || u.role}
                  </td>
                  <td className="p-3 text-xs font-semibold">
                    <span className={isActive ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"}>
                      {isActive ? "نشط" : "معطّل"}
                    </span>
                  </td>
                  <td className="p-3">
                    <Select
                      value={u.role}
                      disabled={busyId === u.id}
                      onValueChange={(val) => changeRole(u.id, val)}
                    >
                      <SelectTrigger className="w-44 min-h-[40px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ALL_ROLES.map((r) => (
                          <SelectItem key={r} value={r}>
                            {ROLE_LABELS[r] || r}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </td>
                  <td className="p-3">
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => openUserLogs(u)}
                        className="gap-1 min-h-[36px]"
                      >
                        <History size={14} /> السجل
                      </Button>
                      <Button
                        type="button"
                        variant={isActive ? "outline" : "default"}
                        size="sm"
                        disabled={busyId === u.id || isSelf}
                        onClick={() => changeRole(u.id, u.role, !isActive)}
                        className="min-h-[36px]"
                      >
                        {isActive ? "تعطيل" : "تفعيل"}
                      </Button>
                      {!isSelf && (
                        <DeleteUserConfirm email={u.email} onConfirm={() => handleDeleteUser(u.id)} iconOnly />
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <AdminPagination page={safePage} totalPages={totalPages} total={filtered.length} onPageChange={setPage} />

      <Dialog open={!!logsDialogUser} onOpenChange={(o) => !o && setLogsDialogUser(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>سجل نشاط: {logsDialogUser?.email}</DialogTitle>
          </DialogHeader>
          {logsLoading ? (
            <div className="py-10 flex justify-center">
              <Loader2 className="animate-spin text-muted-foreground" size={24} />
            </div>
          ) : userLogs.length === 0 ? (
            <p className="text-sm text-muted-foreground py-8 text-center">لا توجد أحداث مسجلة لهذا المستخدم.</p>
          ) : (
            <div className="space-y-2">
              {userLogs.map((log) => (
                <div key={log.id} className="rounded-xl border border-border p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-primary" dir="ltr">{log.action}</span>
                    <span className="text-muted-foreground tabular-nums">
                      {new Date(log.createdAt).toLocaleString("ar-SA")}
                    </span>
                  </div>
                  <p className="text-muted-foreground" dir="ltr">
                    {log.entity} · {log.entityId}
                  </p>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function DeleteUserConfirm({ email, onConfirm, iconOnly = false }) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        {iconOnly ? (
          <button
            type="button"
            aria-label="حذف المستخدم"
            className="p-2 min-h-[36px] min-w-[36px] grid place-items-center hover:bg-destructive/10 rounded-lg"
          >
            <Trash2 size={15} className="text-destructive" />
          </button>
        ) : (
          <Button type="button" variant="outline" size="sm" className="text-destructive gap-1 min-h-[38px]">
            <Trash2 size={14} /> حذف
          </Button>
        )}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>حذف المستخدم</AlertDialogTitle>
          <AlertDialogDescription>
            سيتم حذف الحساب "{email}" نهائياً. إذا كان مرتبطاً بطلبات سابقة يُنصح بتعطيله بدلاً من الحذف.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>إلغاء</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>تأكيد الحذف</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
