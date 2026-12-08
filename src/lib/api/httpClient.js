// HTTP client with auth-token injection, request timeout, and network-error
// handling. Currently UNUSED (DEMO_MODE). Wire the repositories to this client
// once the Django REST Framework backend is live.

import { API_CONFIG } from "./config";
import { tokenStore } from "./tokenStore";

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export async function request(path, { method = "GET", body, headers } = {}) {
  if (API_CONFIG.demoMode) {
    throw new ApiError(0, "DEMO_MODE: لا يوجد خادم متصل. البيانات تجريبية.");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), API_CONFIG.timeoutMs);

  try {
    const token = tokenStore.get();
    const res = await fetch(`${API_CONFIG.baseUrl}${path}`, {
      method,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    });

    if (!res.ok) {
      throw new ApiError(res.status, await res.text());
    }
    return res.status === 204 ? null : await res.json();
  } catch (e) {
    if (e.name === "AbortError") throw new ApiError(0, "انتهت مهلة الاتصال بالخادم");
    if (e instanceof ApiError) throw e;
    throw new ApiError(0, "تعذّر الاتصال بالخادم. تحقق من اتصال الشبكة.");
  } finally {
    clearTimeout(timer);
  }
}