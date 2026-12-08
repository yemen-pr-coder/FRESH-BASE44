// API configuration for the future Django REST Framework + PostgreSQL backend.
// Phase 1 runs entirely in DEMO_MODE — no network calls are made.
// When the backend is ready, set VITE_API_BASE_URL and flip demoMode to false.

export const API_CONFIG = {
  // Placeholder only — replace with the real Django API origin before going live.
  baseUrl: import.meta.env.VITE_API_BASE_URL || "https://api.fresh.example.com/api",
  timeoutMs: 15000,
  demoMode: true,
};

export const ENDPOINTS = {
  login: "/auth/login/",
  register: "/auth/register/",
  refresh: "/auth/token/refresh/",
  products: "/products/",
  product: (id) => `/products/${id}/`,
  categories: "/categories/",
  orders: "/orders/",
  order: (id) => `/orders/${id}/`,
  checkout: "/checkout/",
  addresses: "/addresses/",
};