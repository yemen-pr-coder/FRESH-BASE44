// Date formatting for the storefront. Locale and time zone are explicit so the
// same string renders identically on the server and in the browser.

const LOCALE = "ar-SA";
const TIME_ZONE = "Asia/Riyadh";

/** "10 أكتوبر 2026" style date from an ISO date or date-time string. */
export function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString(LOCALE, {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: TIME_ZONE,
  });
}

/** Date plus time, used on the order timeline steps. */
export function formatDateTime(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(LOCALE, {
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: TIME_ZONE,
  });
}