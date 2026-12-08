// Repository interfaces for the future Django REST Framework backend.
//
// Phase 1 implementations return DEMO data with a small artificial delay to
// mimic network latency and let the UI exercise its loading/success/error
// states. When the API is ready, replace each body with httpClient calls —
// the function signatures stay the same so callers do not change.

import { PRODUCTS, CATEGORIES, DEMO_ORDERS, DEMO_ADDRESSES } from "@/lib/demoData";

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export const ProductRepository = {
  async list() {
    await delay(150);
    return PRODUCTS;
  },
  async byCategory(categoryId) {
    await delay(120);
    return PRODUCTS.filter((p) => p.categoryId === categoryId);
  },
  async get(id) {
    await delay(100);
    return PRODUCTS.find((p) => p.id === id) || null;
  },
  async search(query) {
    await delay(120);
    const q = query.trim();
    return PRODUCTS.filter((p) => p.name.includes(q) || (p.description || "").includes(q));
  },
  async categories() {
    await delay(80);
    return CATEGORIES;
  },
};

export const AuthRepository = {
  // DEMO ONLY — no real credential verification.
  async login({ email, password }) {
    await delay(200);
    return { name: email.split("@")[0] || "عميل", email, token: "demo-token" };
  },
  async register({ name, email, password }) {
    await delay(200);
    return { name, email, token: "demo-token" };
  },
};

export const CartRepository = {
  // Server-side price/stock/discount validation will happen here once the API
  // is ready. Phase 1: returns the local lines unchanged (no server validation).
  async validate(lines) {
    await delay(150);
    return { valid: true, lines };
  },
};

export const OrderRepository = {
  async list() {
    await delay(150);
    return DEMO_ORDERS;
  },
  async get(id) {
    await delay(100);
    return DEMO_ORDERS.find((o) => o.id === id) || null;
  },
  // DEMO ONLY: does NOT submit a real order to any server.
  async placeDemo(order) {
    await delay(300);
    return { ...order, status: "placed", serverAccepted: false };
  },
};

export const AddressRepository = {
  async list() {
    await delay(80);
    return DEMO_ADDRESSES;
  },
};