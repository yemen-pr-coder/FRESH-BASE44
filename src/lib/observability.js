// Optional client-side observability (Vercel Web Analytics + Sentry error capture).
// Completely dormant unless explicitly enabled via public VITE_* environment flags.

let initialized = false;

function readEnv(key) {
  try {
    if (typeof import.meta !== "undefined" && import.meta.env && import.meta.env[key]) {
      return String(import.meta.env[key]).trim();
    }
  } catch {
    // ignore
  }
  return "";
}

function parseClientSentryDsn(dsn) {
  const raw = String(dsn || "").trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:") return null;
    const publicKey = parsed.username;
    const projectId = parsed.pathname.replace(/^\/+/, "").split("/")[0];
    if (!publicKey || !projectId || !/^\d+$/.test(projectId)) return null;
    const basePath = parsed.pathname.replace(new RegExp(`/${projectId}/?$`), "");
    return {
      dsn: raw,
      publicKey,
      envelopeUrl: `${parsed.origin}${basePath}/api/${projectId}/envelope/`,
    };
  } catch {
    return null;
  }
}

export function initOptionalObservability() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;

  // 1) Optional Vercel Web Analytics (same-origin script served by Vercel edge when enabled)
  if (readEnv("VITE_ENABLE_VERCEL_ANALYTICS").toLowerCase() === "true") {
    const existing = document.querySelector('script[data-fresh-vercel-analytics="1"]');
    if (!existing) {
      const script = document.createElement("script");
      script.src = "/_vercel/insights/script.js";
      script.defer = true;
      script.dataset.freshVercelAnalytics = "1";
      document.head.appendChild(script);
    }
  }

  // 2) Optional Sentry browser error reporting (no dynamic external script injection)
  const sentry = parseClientSentryDsn(readEnv("VITE_SENTRY_DSN"));
  if (!sentry) return;

  const sendError = (type, message) => {
    const safeMsg = String(message || "Client error").slice(0, 500);
    const eventId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID().replace(/-/g, "")
        : String(Date.now()).padEnd(32, "0").slice(0, 32);
    const header = { event_id: eventId, sent_at: new Date().toISOString(), dsn: sentry.dsn };
    const payload = {
      event_id: eventId,
      level: "error",
      platform: "javascript",
      timestamp: Date.now() / 1000,
      exception: { values: [{ type: String(type || "Error"), value: safeMsg }] },
      request: { url: window.location.origin + window.location.pathname },
    };
    const body = `${JSON.stringify(header)}\n${JSON.stringify({ type: "event" })}\n${JSON.stringify(payload)}`;
    fetch(sentry.envelopeUrl, {
      method: "POST",
      mode: "cors",
      keepalive: true,
      headers: {
        "Content-Type": "application/x-sentry-envelope",
        "X-Sentry-Auth": `Sentry sentry_version=7, sentry_key=${sentry.publicKey}, sentry_client=fresh-browser/1.0`,
      },
      body,
    }).catch(() => {});
  };

  window.addEventListener("error", (event) => {
    sendError(event?.error?.name || "Error", event?.message || "Unhandled window error");
  });
  window.addEventListener("unhandledrejection", (event) => {
    const reason = event?.reason;
    const msg = reason instanceof Error ? reason.message : String(reason || "Unhandled rejection");
    sendError("UnhandledRejection", msg);
  });
}
