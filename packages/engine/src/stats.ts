import type { Close } from "./types.js";

const HOUR = 3600;

/** Linear-interpolated quantile, q in [0, 1]. */
export function quantile(xs: number[], q: number): number {
  if (xs.length === 0) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo]! + (s[hi]! - s[lo]!) * (pos - lo);
}

export function stdev(xs: number[]): number {
  if (xs.length < 2) return NaN;
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1));
}

/**
 * Hourly log returns. A return across a gap of k hours is divided by √k,
 * so quiet stretches don't read as one big hourly move.
 */
export function hourlyReturns(closes: Close[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < closes.length; i++) {
    const a = closes[i - 1]!;
    const b = closes[i]!;
    if (a.c <= 0 || b.c <= 0) continue;
    const k = Math.max(1, Math.round((b.ts - a.ts) / HOUR));
    out.push(Math.log(b.c / a.c) / Math.sqrt(k));
  }
  return out;
}

/**
 * For every start candle, the worst fall from its close to the lowest close
 * within the next `hours` hours (0 if it never falls). Path drawdown, not
 * end-to-end change: a position gets liquidated on the way down, even if the
 * price recovers by the end of the window.
 * Only windows that fit fully inside the data are counted.
 */
export function windowDrawdowns(closes: Close[], hours: number): number[] {
  const span = hours * HOUR;
  const last = closes.at(-1)?.ts ?? 0;
  const out: number[] = [];
  // Monotonic deque of indices with increasing closes: the front is the window minimum.
  const dq: number[] = [];
  let j = 0;
  for (let i = 0; i < closes.length; i++) {
    const start = closes[i]!;
    if (start.ts + span > last) break;
    if (start.c <= 0) continue;
    while (j < closes.length && closes[j]!.ts <= start.ts + span) {
      while (dq.length && closes[dq.at(-1)!]!.c >= closes[j]!.c) dq.pop();
      dq.push(j++);
    }
    while (dq.length && dq[0]! < i) dq.shift();
    const min = closes[dq[0]!]!.c;
    out.push(Math.max(0, 1 - min / start.c));
  }
  return out;
}

/** One-sided 99% z-score. */
export const Z99 = 2.326;

/**
 * 99th-percentile fall over `hours`: the larger of the observed one and the
 * one a normal model with this sigma gives. History sets the fat tail; the
 * normal floor keeps a calm stretch from reading as no risk.
 */
export function drop99(closes: Close[], hours: number, sigmaHourly: number): number {
  const observed = quantile(windowDrawdowns(closes, hours), 0.99);
  const normal = 1 - Math.exp(-Z99 * sigmaHourly * Math.sqrt(hours));
  return Math.max(Number.isNaN(observed) ? 0 : observed, normal);
}
