import { describe, expect, it } from "vitest";
import { estimateDepth, NAIVE_75, replay, RISK_DESK, type Ohlc, type ReplayInputs } from "../src/index.js";

const H = 3600;
const T0 = 1_700_000_000 - (1_700_000_000 % H);

/** Seeded random walk of hourly candles. */
function walk(days: number, sigma: number, seed = 3, start = 100): Ohlc[] {
  let s = seed;
  const rnd = () => ((s = (s * 1_103_515_245 + 12_345) % 2 ** 31) / 2 ** 31);
  const normal = () => Math.sqrt(-2 * Math.log(rnd() || 1e-12)) * Math.cos(2 * Math.PI * rnd());
  const out: Ohlc[] = [];
  let p = start;
  for (let i = 0; i < days * 24; i++) {
    const c = p * Math.exp(sigma * normal());
    out.push({ ts: T0 + i * H, o: p, h: Math.max(p, c), l: Math.min(p, c), c });
    p = c;
  }
  return out;
}

const flat = (days: number, price = 100): Ohlc[] =>
  Array.from({ length: days * 24 }, (_, i) => ({ ts: T0 + i * H, o: price, h: price, l: price, c: price }));

/** Multiply every candle from `fromDay` on by `factor`: a one-hour gap down that stays down. */
function crash(candles: Ohlc[], fromDay: number, factor: number): Ohlc[] {
  const at = T0 + fromDay * 86_400;
  return candles.map((k) => {
    if (k.ts < at) return k;
    const f = (x: number) => x * factor;
    return { ...k, o: f(k.o), h: f(k.h), l: f(k.l), c: f(k.c) };
  });
}

function input(candles: Ohlc[], depth = 10_000_000): ReplayInputs {
  return {
    mint: "MINT",
    symbol: "TKN",
    decimals: 6,
    pricePool: "POOL",
    candles,
    depthUsd: candles.map(() => depth),
    token: { mintAuthority: null, freezeAuthority: null, top10Pct: 10, holdersCount: 1 },
  };
}

describe("replay", () => {
  it("a flat market lends, repays and loses nothing", () => {
    const r = replay(input(flat(40)), NAIVE_75, { loanLifeHours: 24 });
    const hours = 10 * 24;
    expect(r.series).toHaveLength(hours);
    expect(r.summary.originatedUsd).toBeCloseTo(hours * 0.002 * 10_000_000 * 0.75, 2);
    expect(r.summary.peakOpenDebtUsd).toBeCloseTo(24 * 0.002 * 10_000_000 * 0.75, 2); // 24 loans live at once
    expect(r.summary.liquidations).toBe(0);
    expect(r.summary.badDebtUsd).toBe(0);
  });

  it("a 40% gap down leaves bad debt at 75% LTV", () => {
    const r = replay(input(crash(flat(40), 35, 0.6)), NAIVE_75);
    expect(r.summary.liquidations).toBeGreaterThan(0);
    // Each loan is 75% of collateral; collateral now sells at 60% of entry, minus impact.
    expect(r.summary.badDebtRate).toBeGreaterThan(0.15);
    expect(r.summary.worstHour!.ts).toBe(T0 + 35 * 86_400 + H); // sold one hour after the trigger
  });

  it("a crowded exit costs more: the same crash with twice the demand loses a bigger share", () => {
    const candles = crash(flat(40), 35, 0.7);
    const small = replay(input(candles), NAIVE_75, { demandShareOfDepth: 0.001 }).summary;
    const big = replay(input(candles), NAIVE_75, { demandShareOfDepth: 0.004 }).summary;
    expect(big.badDebtRate).toBeGreaterThan(small.badDebtRate);
  });

  it("Risk Desk lends less into a volatile market and loses less in its crash", () => {
    const candles = crash(walk(40, 0.02), 37, 0.6);
    const naive = replay(input(candles), NAIVE_75).summary;
    const rd = replay(input(candles), RISK_DESK).summary;
    expect(rd.badDebtUsd).toBeLessThan(naive.badDebtUsd);
    expect(rd.originatedUsd).toBeLessThan(naive.originatedUsd);
    expect(rd.originatedUsd).toBeGreaterThan(0);
  });

  it("the supply cap turns borrowers away when demand outruns depth", () => {
    const r = replay(input(walk(40, 0.01)), RISK_DESK, { demandShareOfDepth: 0.05 }).summary;
    expect(r.hoursAtCap).toBeGreaterThan(0);
  });

  it("Risk Desk never sees the future: changing later candles leaves earlier hours alone", () => {
    const a = walk(36, 0.01);
    const b = crash(a, 34, 0.5);
    const ra = replay(input(a), RISK_DESK).series;
    const rb = replay(input(b), RISK_DESK).series;
    const before = (s: typeof ra) => s.filter((p) => p.ts < T0 + 34 * 86_400);
    expect(before(rb)).toEqual(before(ra));
    expect(rb.at(-1)!.ltvBps).not.toBe(ra.at(-1)!.ltvBps);
  });

  it("estimates past depth from price", () => {
    expect(estimateDepth(1_000_000, 100, 25)).toBeCloseTo(500_000);
    expect(estimateDepth(1_000_000, 0, 25)).toBe(1_000_000);
  });
});
