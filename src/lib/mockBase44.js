// In-memory Base44 mock store for running outside the Base44 platform
// (e.g. AI Studio preview / local development without Base44-App-Id headers).
// Seeded from demoData.js and DEFAULT_STORE_SETTINGS.

import { PRODUCTS, CATEGORIES, DEMO_ORDERS, PROMO_IMAGE } from "@/lib/demoData";
import { DEFAULT_STORE_SETTINGS } from "@/lib/adminValidation";

const store = {
  Product: PRODUCTS.map((p) => ({
    ...p,
    active: p.available !== false,
    stock: p.available === false ? 0 : 25,
    created_date: "2026-10-01T08:00:00.000Z",
    updated_date: "2026-10-01T08:00:00.000Z",
  })),
  Category: CATEGORIES.map((c, idx) => ({
    id: c.id,
    slug: c.id,
    name: c.name,
    emoji: c.emoji,
    active: true,
    sortOrder: idx,
    created_date: "2026-10-01T08:00:00.000Z",
    updated_date: "2026-10-01T08:00:00.000Z",
  })),
  Promotion: [
    {
      id: "promo-1",
      title: "عروض موسمية طازجة",
      subtitle: "خصومات على الفواكه والخضروات والورقيات المنتقاة يومياً",
      badge: "عرض خاص",
      image: PROMO_IMAGE,
      discountPercent: 15,
      active: true,
      created_date: "2026-10-01T08:00:00.000Z",
      updated_date: "2026-10-01T08:00:00.000Z",
    },
  ],
  StoreSettings: [
    {
      id: "settings-1",
      ...DEFAULT_STORE_SETTINGS,
      created_date: "2026-10-01T08:00:00.000Z",
      updated_date: "2026-10-01T08:00:00.000Z",
    },
  ],
  Order: DEMO_ORDERS.map((o) => ({
    ...o,
    code: o.id,
    created_date: `${o.date}T10:00:00.000Z`,
    updated_date: `${o.date}T10:00:00.000Z`,
  })),
  StockMovement: [],
};

let seq = 1000;
function nextId(prefix) {
  seq += 1;
  return `${prefix}-${Date.now()}-${seq}`;
}

function matchesCondition(value, cond) {
  if (cond !== null && typeof cond === "object" && !Array.isArray(cond)) {
    for (const [op, target] of Object.entries(cond)) {
      if (op === "$gte" && !(value >= target)) return false;
      if (op === "$gt" && !(value > target)) return false;
      if (op === "$lte" && !(value <= target)) return false;
      if (op === "$lt" && !(value < target)) return false;
      if (op === "$in" && (!Array.isArray(target) || !target.includes(value))) return false;
      if (op === "$ne" && value === target) return false;
    }
    return true;
  }
  return value === cond;
}

function matchesQuery(item, query = {}) {
  for (const [key, cond] of Object.entries(query)) {
    if (!matchesCondition(item?.[key], cond)) return false;
  }
  return true;
}

function sortItems(items, sort) {
  if (!sort) return items;
  const desc = sort.startsWith("-");
  const field = desc ? sort.slice(1) : sort;
  return [...items].sort((a, b) => {
    const va = a?.[field];
    const vb = b?.[field];
    if (va === vb) return 0;
    if (va == null) return 1;
    if (vb == null) return -1;
    const cmp = typeof va === "number" && typeof vb === "number"
      ? va - vb
      : String(va).localeCompare(String(vb));
    return desc ? -cmp : cmp;
  });
}

function createEntityRepo(name) {
  const getList = () => {
    if (!store[name]) store[name] = [];
    return store[name];
  };

  return {
    async filter(query = {}, opts = {}) {
      let items = getList().filter((item) => matchesQuery(item, query));
      if (opts?.sort) items = sortItems(items, opts.sort);
      const limit = opts?.limit ?? 100;
      return { items: items.slice(0, limit).map((i) => ({ ...i })) };
    },
    async list(sort, limit = 100) {
      let items = getList();
      if (sort) items = sortItems(items, sort);
      return items.slice(0, limit).map((i) => ({ ...i }));
    },
    async get(id) {
      const found = getList().find((item) => item.id === id);
      if (!found) {
        throw Object.assign(new Error(`${name} not found`), { status: 404 });
      }
      return { ...found };
    },
    async create(data) {
      const now = new Date().toISOString();
      const record = {
        id: data?.id || nextId(name.toLowerCase()),
        ...data,
        created_date: data?.created_date || now,
        updated_date: now,
      };
      getList().push(record);
      return { ...record };
    },
    async bulkCreate(items = []) {
      const created = [];
      for (const item of items) {
        created.push(await this.create(item));
      }
      return created;
    },
    async update(id, patch) {
      const list = getList();
      const idx = list.findIndex((item) => item.id === id);
      if (idx === -1) {
        throw Object.assign(new Error(`${name} not found`), { status: 404 });
      }
      list[idx] = { ...list[idx], ...patch, updated_date: new Date().toISOString() };
      return { ...list[idx] };
    },
    async updateMany(query = {}, update = {}) {
      const list = getList();
      let updated = 0;
      for (let i = 0; i < list.length; i += 1) {
        if (!matchesQuery(list[i], query)) continue;
        const next = { ...list[i], updated_date: new Date().toISOString() };
        if (update.$inc) {
          for (const [k, delta] of Object.entries(update.$inc)) {
            next[k] = (Number(next[k]) || 0) + Number(delta);
          }
        }
        for (const [k, v] of Object.entries(update)) {
          if (!k.startsWith("$")) next[k] = v;
        }
        list[i] = next;
        updated += 1;
      }
      return { updated };
    },
    async delete(id) {
      const list = getList();
      const idx = list.findIndex((item) => item.id === id);
      if (idx !== -1) list.splice(idx, 1);
      return { ok: true };
    },
    async count(query = {}) {
      return getList().filter((item) => matchesQuery(item, query)).length;
    },
    async aggregate({ groupBy, sum = [] } = {}) {
      const list = getList();
      if (!groupBy) {
        const row = { count: list.length };
        for (const field of sum) {
          row[`sum_${field}`] = list.reduce((acc, item) => acc + (Number(item?.[field]) || 0), 0);
        }
        return { rows: [row] };
      }
      const groups = new Map();
      for (const item of list) {
        const key = item?.[groupBy] ?? "unknown";
        if (!groups.has(key)) {
          const init = { [groupBy]: key, count: 0 };
          for (const field of sum) init[`sum_${field}`] = 0;
          groups.set(key, init);
        }
        const row = groups.get(key);
        row.count += 1;
        for (const field of sum) {
          row[`sum_${field}`] += Number(item?.[field]) || 0;
        }
      }
      return { rows: Array.from(groups.values()) };
    },
  };
}

const entitiesProxy = new Proxy(
  {},
  {
    get(target, prop) {
      if (typeof prop !== "string") return undefined;
      if (!target[prop]) target[prop] = createEntityRepo(prop);
      return target[prop];
    },
  }
);

export function getLocalMockBase44(_request) {
  const client = {
    entities: entitiesProxy,
    auth: {
      async me() {
        throw Object.assign(new Error("Unauthorized"), { status: 401 });
      },
    },
  };
  client.asServiceRole = client;
  return client;
}
