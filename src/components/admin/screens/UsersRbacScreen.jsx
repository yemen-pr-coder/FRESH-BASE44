import { useState } from "react";
import { getRouteApi, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ShieldCheck, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { adminCreateUser, adminUpdateUserRole } from "@/lib/server-fns";
import { ALL_ROLES, ENTERPRISE_ADMIN_ROLES, ROLE_LABELS, ROLE_PERMISSIONS } from "@/lib/rbac";
import { PageHeader } from "@/components/admin/AdminUi";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const routeApi = getRouteApi("/admin/users");

export function UsersRbacScreen() {
  const router = useRouter();
  const { users } = routeApi.useLoaderData();
  const updateRoleFn = useServerFn(adminUpdateUserRole);
  const createUserFn = useServerFn(adminCreateUser);
  const [busyId, setBusyId] = useState("");
  const [creating, setCreating] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState("viewer");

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

  return (
    <div className="space-y-6">
      <PageHeader
        title="المستخدمون والصلاحيات (RBAC)"
        subtitle="إدارة الأدوار التشغيلية وحالة الحسابات لفريق المتجر"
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

      <div className="overflow-x-auto rounded-2xl border border-border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-muted-foreground">
            <tr>
              <th className="text-start font-semibold p-3">البريد الإلكتروني</th>
              <th className="text-start font-semibold p-3">الدور</th>
              <th className="text-start font-semibold p-3">الحالة</th>
              <th className="text-start font-semibold p-3">الصلاحيات الفعالة</th>
              <th className="text-start font-semibold p-3">تعديل الدور</th>
              <th className="text-start font-semibold p-3">إجراء</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => {
              const isActive = u.isActive !== false;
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
                  <td className="p-3 text-xs text-muted-foreground" dir="ltr">
                    {(ROLE_PERMISSIONS[u.role] || []).length} صلاحيات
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
                    <Button
                      type="button"
                      variant={isActive ? "outline" : "default"}
                      size="sm"
                      disabled={busyId === u.id}
                      onClick={() => changeRole(u.id, u.role, !isActive)}
                    >
                      {isActive ? "تعطيل" : "تفعيل"}
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
