// Decimal-safe money handling for Saudi Riyal (SAR).
// All monetary values are stored and computed as INTEGER halalas
// (1 SAR = 100 halalas) to avoid floating-point arithmetic errors.
// Quantities are multiplied against halalas and the result is rounded
// back to the nearest halala, so no fractional currency is ever lost.

export const SAR_HALALA = 100;

/** Convert a decimal riyal value (number or string) to integer halalas. */
export function sarToHalalas(riyals) {
  const n = typeof riyals === "string" ? parseFloat(riyals) : riyals;
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * SAR_HALALA);
}

/** Format integer halalas as a localized SAR string, e.g. "12.50 ر.س". */
export function formatSar(halalas) {
  const sign = halalas < 0 ? "-" : "";
  const abs = Math.abs(Math.round(halalas));
  const riyals = Math.floor(abs / SAR_HALALA);
  const halala = abs % SAR_HALALA;
  return `${sign}${riyals}.${String(halala).padStart(2, "0")} ر.س`;
}

/** Compute a line total in halalas from a per-unit price and a quantity. */
export function lineTotalHalalas(pricePerUnitHalalas, quantity) {
  return Math.round(pricePerUnitHalalas * quantity);
}

/** Sum an array of halala values into a single integer. */
export function sumHalalas(values) {
  return values.reduce((acc, v) => acc + v, 0);
}

/** Format a quantity respecting its step (e.g. 0.5 kg). */
export function formatQty(value, step = 1) {
  if (step < 1) {
    return Number.isInteger(value) ? String(value) : value.toFixed(1);
  }
  return String(value);
}