/** Dollars: $1.2B, $340K, $12,345, $0.42. */
export function usd(x: number, opts: { compact?: boolean } = {}) {
  if (!Number.isFinite(x)) return "–";
  if (x === 0) return "$0";
  const compact = opts.compact ?? Math.abs(x) >= 100_000;
  if (compact) {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }).format(x);
  }
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: Math.abs(x) < 10 ? 2 : 0 }).format(x);
}

/** A token price, with enough digits for cheap tokens: $142.31, $0.8734, $0.00002113. */
export function price(x: number) {
  if (!Number.isFinite(x) || x <= 0) return "–";
  const digits = x >= 1 ? 2 : Math.min(10, 3 - Math.floor(Math.log10(x)));
  return `$${x.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

/** 0.5719 → "57.2%". */
export const pct = (x: number, digits = 1) => (Number.isFinite(x) ? `${(x * 100).toFixed(digits)}%` : "–");

/** Basis points → "57.19%". */
export const bps = (b: number) => `${(b / 100).toFixed(2)}%`;

/** Token amounts: 1,234.5678 or 12.3M. */
export function amount(x: number) {
  if (Math.abs(x) >= 1_000_000) return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(x);
  return x.toLocaleString("en-US", { maximumFractionDigits: x >= 100 ? 2 : 4 });
}

export const shortKey = (k: string, n = 4) => `${k.slice(0, n)}…${k.slice(-n)}`;

export function utc(ts: number) {
  return new Date(ts * 1000).toLocaleString("en-GB", { timeZone: "UTC", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) + " UTC";
}

export function day(ts: number) {
  return new Date(ts * 1000).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "2-digit" });
}
