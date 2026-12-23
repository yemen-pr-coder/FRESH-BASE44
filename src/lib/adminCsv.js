// Pure CSV serialization and parsing helpers for product import/export.

import { PRODUCT_UNITS, validateProduct } from "@/lib/adminValidation";

const CSV_HEADERS = [
  "name",
  "nameEn",
  "categoryId",
  "priceHalalas",
  "salePriceHalalas",
  "unit",
  "unitLabel",
  "step",
  "stock",
  "active",
  "description",
  "expiryDate",
  "image",
];

function escapeCsvCell(value) {
  const s = value === null || value === undefined ? "" : String(value);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function formatProductsCsv(products = []) {
  const lines = [CSV_HEADERS.join(",")];
  for (const p of products) {
    lines.push(
      [
        p.name || "",
        p.nameEn || "",
        p.categoryId || "",
        Number(p.priceHalalas || 0),
        p.salePriceHalalas ?? "",
        p.unit || "kg",
        p.unitLabel || "الكيلو",
        Number(p.step || 0.5),
        Number(p.stock || 0),
        p.active === false ? "false" : "true",
        p.description || "",
        p.expiryDate || "",
        p.image || "",
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }
  // UTF-8 BOM ensures Excel opens Arabic text cleanly
  return `\uFEFF${lines.join("\r\n")}`;
}

export function parseCsvMatrix(text) {
  const clean = String(text || "").replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    const next = clean[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\r" && next === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      i += 1;
    } else if (ch === "\n" || ch === "\r") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => String(c).trim() !== ""));
}

const UNIT_DEFAULT_LABELS = {
  kg: "الكيلو",
  piece: "حبة",
  bundle: "حزمة",
  box: "صندوق",
};

export function parseProductsCsv(csvText, fallbackCategorySlug = "fruits") {
  const matrix = parseCsvMatrix(csvText);
  if (matrix.length < 2) {
    return { rows: [], errors: ["الملف فارغ أو لا يحتوي على صفوف بيانات"] };
  }

  const rawHeaders = matrix[0].map((h) => String(h || "").trim());
  const rows = [];
  const errors = [];

  for (let r = 1; r < matrix.length; r += 1) {
    const values = matrix[r];
    const record = {};
    rawHeaders.forEach((h, idx) => {
      record[h] = values[idx] ?? "";
    });

    const unit = PRODUCT_UNITS.includes(String(record.unit || "").trim())
      ? String(record.unit).trim()
      : "kg";
    const stepRaw = Number(record.step);
    const step =
      Number.isFinite(stepRaw) && stepRaw > 0
        ? unit === "kg"
          ? stepRaw === 1
            ? 1
            : 0.5
          : 1
        : unit === "kg"
          ? 0.5
          : 1;

    const priceRaw = Number(record.priceHalalas);
    const saleRaw = String(record.salePriceHalalas || "").trim();
    const saleParsed = saleRaw ? Number(saleRaw) : null;
    const stockRaw = Number(record.stock);
    const activeText = String(record.active ?? "true").trim().toLowerCase();

    const item = {
      name: String(record.name || "").trim(),
      nameEn: String(record.nameEn || "").trim(),
      categoryId: String(record.categoryId || fallbackCategorySlug).trim() || fallbackCategorySlug,
      priceHalalas: Number.isFinite(priceRaw) ? Math.round(priceRaw) : NaN,
      salePriceHalalas: saleParsed && Number.isFinite(saleParsed) && saleParsed > 0 ? Math.round(saleParsed) : null,
      unit,
      unitLabel: String(record.unitLabel || UNIT_DEFAULT_LABELS[unit] || "الكيلو").trim(),
      step,
      stock: Number.isFinite(stockRaw) ? Math.max(0, stockRaw) : 0,
      active: activeText !== "false" && activeText !== "0" && activeText !== "no",
      description: String(record.description || "").trim(),
      expiryDate: String(record.expiryDate || "").trim(),
      image: String(record.image || "").trim(),
    };

    const validation = validateProduct(item);
    if (!validation.valid) {
      errors.push(`سطر ${r + 1}: ${Object.values(validation.errors).join("، ")}`);
    } else {
      rows.push(item);
    }
  }

  return { rows, errors };
}
