// Optional server-side error monitoring (structured JSON logs + Sentry Envelope API).
// Zero external dependencies; completely dormant when SENTRY_DSN is not configured.

const REDACTED_KEYS = new Set([
  "password",
  "passwordhash",
  "password_hash",
  "token",
  "authorization",
  "cookie",
  "secret",
  "service_role_key",
  "database_url",
  "apikey",
  "cron_secret",
]);

function scrubValue(value, depth = 0) {
  if (depth > 4) return "[max-depth]";
  if (value === null || value === undefined) return value;
  if (typeof value === "string") {
    return value
      .replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, "postgresql://[REDACTED]")
      .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
      .slice(0, 800);
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => scrubValue(item, depth + 1));
  }
  if (typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (REDACTED_KEYS.has(k.toLowerCase())) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = scrubValue(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}

export function parseSentryDsn(dsn) {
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
      projectId,
      envelopeUrl: `${parsed.origin}${basePath}/api/${projectId}/envelope/`,
    };
  } catch {
    return null;
  }
}

export function isServerMonitoringConfigured() {
  return Boolean(parseSentryDsn(process.env.SENTRY_DSN));
}

export async function captureServerException(error, context = {}) {
  const errObj = error instanceof Error ? error : new Error(String(error || "Unknown error"));
  const safeContext = scrubValue(context);
  const safeMessage = scrubValue(errObj.message);

  const logEntry = {
    timestamp: new Date().toISOString(),
    level: "error",
    event: "server_error",
    name: errObj.name || "Error",
    message: safeMessage,
    context: safeContext,
  };
  console.error(JSON.stringify(logEntry));

  const parsedDsn = parseSentryDsn(process.env.SENTRY_DSN);
  if (!parsedDsn) return { reported: false, reason: "not_configured" };

  const eventId = crypto.randomUUID().replace(/-/g, "");
  const header = {
    event_id: eventId,
    sent_at: new Date().toISOString(),
    dsn: parsedDsn.dsn,
  };
  const itemHeader = { type: "event" };
  const payload = {
    event_id: eventId,
    level: "error",
    platform: "node",
    environment: process.env.VERCEL_ENV || process.env.NODE_ENV || "production",
    timestamp: Date.now() / 1000,
    exception: {
      values: [
        {
          type: errObj.name || "Error",
          value: safeMessage,
        },
      ],
    },
    extra: safeContext,
  };
  const body = `${JSON.stringify(header)}\n${JSON.stringify(itemHeader)}\n${JSON.stringify(payload)}`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2000);
    try {
      const res = await fetch(parsedDsn.envelopeUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-sentry-envelope",
          "X-Sentry-Auth": `Sentry sentry_version=7, sentry_key=${parsedDsn.publicKey}, sentry_client=fresh-monitor/1.0`,
        },
        body,
        signal: controller.signal,
      });
      return { reported: res.ok, status: res.status, eventId };
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return { reported: false, reason: "transport_failed" };
  }
}
