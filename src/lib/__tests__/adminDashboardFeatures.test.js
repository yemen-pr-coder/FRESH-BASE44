import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { formatProductsCsv, parseProductsCsv } from "@/lib/adminCsv";
import { DEFAULT_STORE_SETTINGS, validateStoreSettings } from "@/lib/adminValidation";
import { hasPermission, PERMISSIONS } from "@/lib/rbac";

function readRepoFile(relPath) {
  return readFileSync(path.resolve(process.cwd(), relPath), "utf8");
}

describe("Product CSV export and import helpers", () => {
  it("formats products with UTF-8 BOM and round-trips through parseProductsCsv", () => {
    const csv = formatProductsCsv([
      {
        name: "طماطم بلدي, طازجة",
        nameEn: "Local Tomatoes",
        categoryId: "vegetables",
        priceHalalas: 850,
        salePriceHalalas: 700,
        unit: "kg",
        unitLabel: "الكيلو",
        step: 0.5,
        stock: 30,
        active: true,
        description: "مزارع القصيم",
        expiryDate: "2027-01-10",
        image: "",
      },
    ]);

    expect(csv.startsWith("\uFEFF")).toBe(true);
    const parsed = parseProductsCsv(csv);
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0].name).toBe("طماطم بلدي, طازجة");
    expect(parsed.rows[0].priceHalalas).toBe(850);
    expect(parsed.rows[0].salePriceHalalas).toBe(700);
    expect(parsed.rows[0].categoryId).toBe("vegetables");
  });

  it("collects row-level validation errors without crashing", () => {
    const badCsv = "name,categoryId,priceHalalas,unit,unitLabel,step,stock\n,fruits,-100,kg,الكيلو,0.5,5";
    const parsed = parseProductsCsv(badCsv);
    expect(parsed.rows).toHaveLength(0);
    expect(parsed.errors.length).toBeGreaterThan(0);
  });
});

describe("Store settings vatRate validation", () => {
  it("accepts valid vatRate values between 0 and 1", () => {
    expect(validateStoreSettings({ ...DEFAULT_STORE_SETTINGS, vatRate: 0.15 }).valid).toBe(true);
    expect(validateStoreSettings({ ...DEFAULT_STORE_SETTINGS, vatRate: 0 }).valid).toBe(true);
    expect(validateStoreSettings({ ...DEFAULT_STORE_SETTINGS, vatRate: 1 }).valid).toBe(true);
  });

  it("rejects out-of-range vatRate values", () => {
    const over = validateStoreSettings({ ...DEFAULT_STORE_SETTINGS, vatRate: 1.5 });
    const neg = validateStoreSettings({ ...DEFAULT_STORE_SETTINGS, vatRate: -0.05 });
    expect(over.valid).toBe(false);
    expect(over.errors.vatRate).toBeDefined();
    expect(neg.valid).toBe(false);
    expect(neg.errors.vatRate).toBeDefined();
  });
});

describe("Admin layout, responsive grids, and new route RBAC protections", () => {
  it("keeps fixed 240px desktop sidebar on lg+ and MobileMenu on mobile", () => {
    const layoutSrc = readRepoFile("src/components/admin/AdminLayout.jsx");
    expect(layoutSrc).toContain("w-60");
    expect(layoutSrc).toContain("hidden lg:flex");
    expect(layoutSrc).toContain("lg:ms-60");
    expect(layoutSrc).toContain("MobileMenu");
    expect(layoutSrc).toContain('to: "/admin/settings"');
    expect(layoutSrc).toContain('to: "/admin/customers"');
    expect(layoutSrc).toContain('to: "/admin/reports"');
    expect(layoutSrc).toContain('to: "/admin/audit-logs"');
    expect(layoutSrc).toContain('to: "/admin/backup"');
    expect(layoutSrc).toContain('to: "/admin/import-export"');
  });

  it("uses responsive 1/2/4 grid on dashboard and 1/3 grid on health page", () => {
    const dashSrc = readRepoFile("src/components/admin/screens/DashboardScreen.jsx");
    const healthSrc = readRepoFile("src/components/admin/screens/AdminHealthScreen.jsx");
    expect(dashSrc).toContain("grid-cols-1 md:grid-cols-2 lg:grid-cols-4");
    expect(healthSrc).toContain("grid-cols-1 md:grid-cols-3");
  });

  it("guards all new admin routes with least-privilege RBAC permissions", () => {
    const settingsRoute = readRepoFile("src/routes/admin.settings.jsx");
    const customersRoute = readRepoFile("src/routes/admin.customers.jsx");
    const reportsRoute = readRepoFile("src/routes/admin.reports.jsx");
    const auditRoute = readRepoFile("src/routes/admin.audit-logs.jsx");
    const backupRoute = readRepoFile("src/routes/admin.backup.jsx");
    const csvRoute = readRepoFile("src/routes/admin.import-export.jsx");

    expect(settingsRoute).toContain("PERMISSIONS.SETTINGS_EDIT");
    expect(customersRoute).toContain("PERMISSIONS.ORDERS_VIEW");
    expect(reportsRoute).toContain("PERMISSIONS.ORDERS_VIEW");
    expect(auditRoute).toContain("PERMISSIONS.SETTINGS_EDIT");
    expect(backupRoute).toContain("PERMISSIONS.SETTINGS_EDIT");
    expect(csvRoute).toContain("PERMISSIONS.PRODUCTS_EDIT");

    // Viewer cannot mutate settings or import CSV
    const viewer = { id: "v-1", role: "viewer" };
    expect(hasPermission(viewer, PERMISSIONS.SETTINGS_EDIT)).toBe(false);
    expect(hasPermission(viewer, PERMISSIONS.PRODUCTS_EDIT)).toBe(false);
  });
});
