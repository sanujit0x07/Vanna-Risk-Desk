import { describe, expect, it } from "vitest";
import {
  computeParams,
  drop99,
  inputsHash,
  quantile,
  sellableUsd,
  snapshotInputs,
  stdev,
  toBaseUnits,
  windowDrawdowns,
  type Close,
  type EngineInputs,
} from "../src/index.js";

const H = 3600;
const T0 = 1_700_000_000 - (1_700_000_000 % H);

/** Seeded random walk: `days` of hourly closes with hourly log-vol `sigma`. */
function walk(days: number, sigma: number, seed = 1, start = 100): Close[] {
  let s = seed;
  const rnd = () => ((s = (s * 1_103_515_245 + 12_345) % 2 ** 31) / 2 ** 31);
  const normal = () => Math.sqrt(-2 * Math.log(rnd() || 1e-12)) * Math.cos(2 * Math.PI * rnd());
  const out: Close[] = [];
  let p = start;
  for (let i = 0; i < days * 24; i++) {
    out.push({ ts: T0 + i * H, c: p });
    p *= Math.exp(sigma * normal());
  }
  return out;
}

function inputs(over: Partial<EngineInputs> = {}): EngineInputs {
  const closes = over.closes ?? walk(90, 0.01);
  return {
    mint: "MINT",
    symbol: "TKN",
    decimals: 6,
    asOf: closes.at(-1)!.ts,
    pricePool: "POOL",
    closes,
    pools: [{ address: "POOL", reserveUsd: 20_000_000 }],
    token: { mintAuthority: null, freezeAuthority: null, top10Pct: 10, holdersCount: 100_000 },
    ...over,
  };
}

describe("stats", () => {
  it("quantile and stdev", () => {
    expect(quantile([1, 2, 3, 4, 5], 0.5)).toBe(3);
    expect(quantile([0, 10], 0.99)).toBeCloseTo(9.9);
    expect(stdev([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(2.138, 3);
  });

  it("counts the low inside a window even when the price recovers", () => {
    const c = [100, 70, 100, 100].map((c, i) => ({ ts: T0 + i * H, c }));
    expect(windowDrawdowns(c, 2)).toEqual([0.30000000000000004, 0]);
  });

  it("handles hours with no trades", () => {
    const c = [
      { ts: T0, c: 100 },
      { ts: T0 + 5 * H, c: 50 },
      { ts: T0 + 6 * H, c: 60 },
    ];
    expect(windowDrawdowns(c, 4)).toEqual([0]); // the 50 is outside the first 4 hours
    expect(windowDrawdowns(c, 5)).toEqual([0.5]);
  });

  it("never reads a flat stretch as no risk", () => {
    const flat = Array.from({ length: 1000 }, (_, i) => ({ ts: T0 + i * H, c: 1 }));
    expect(drop99(flat, 24, 0)).toBe(0);
    expect(drop99(flat, 24, 0.01)).toBeCloseTo(1 - Math.exp(-2.326 * 0.01 * Math.sqrt(24)), 6);
  });

  it("sellableUsd sells exactly to the slippage limit in a constant-product pool", () => {
    const depth = 2_000_000;
    const x = sellableUsd(depth, 0.1);
    const X = depth / 2;
    expect(1 - X / (X + x)).toBeCloseTo(0.1, 10);
  });
});

describe("computeParams", () => {
  it("gives sane, ordered parameters for a liquid token", () => {
    const r = computeParams(inputs());
    const p = r.params;
    expect(p.listable).toBe(true);
    expect(p.ltvBps).toBeGreaterThan(0);
    expect(p.ltvBps).toBeLessThan(p.liqThresholdBps);
    expect(p.liqThresholdBps).toBeLessThanOrEqual(9000);
    expect(p.liqBonusBps).toBeGreaterThanOrEqual(400);
    expect(p.liqBonusBps).toBeLessThanOrEqual(1500);
    expect(BigInt(p.supplyCap)).toBeGreaterThan(0n);
    expect(r.metrics.sigmaHourly).toBeCloseTo(0.01, 2);
  });

  it("a position at max LTV survives the 1-in-100 fall, and one at threshold stays solvent", () => {
    const r = computeParams(inputs());
    const ltv = r.params.ltvBps / 1e4;
    const lt = r.params.liqThresholdBps / 1e4;
    const d = r.metrics.drop99Liq;
    const bonus = r.params.liqBonusBps / 1e4;
    expect(ltv / (1 - d)).toBeLessThanOrEqual(lt + 1e-4);
    expect((1 - d) - lt * (1 + bonus)).toBeGreaterThanOrEqual(-1e-4);
  });

  it("more volatile → lower LTV and threshold, higher bonus", () => {
    const calm = computeParams(inputs({ closes: walk(90, 0.005) })).params;
    const wild = computeParams(inputs({ closes: walk(90, 0.03) })).params;
    expect(wild.ltvBps).toBeLessThan(calm.ltvBps);
    expect(wild.liqThresholdBps).toBeLessThan(calm.liqThresholdBps);
    expect(wild.liqBonusBps).toBeGreaterThan(calm.liqBonusBps);
  });

  it("deeper pools → bigger supply cap", () => {
    const thin = computeParams(inputs({ pools: [{ address: "A", reserveUsd: 1_000_000 }] })).metrics.supplyCapUsd;
    const deep = computeParams(
      inputs({ pools: [{ address: "A", reserveUsd: 1_000_000 }, { address: "B", reserveUsd: 9_000_000 }] }),
    ).metrics.supplyCapUsd;
    expect(deep / thin).toBeCloseTo(10, 6);
  });

  it("mint authority makes it not listable but keeps threshold and bonus", () => {
    const r = computeParams(inputs({ token: { mintAuthority: "X", freezeAuthority: null, top10Pct: 10, holdersCount: 1 } }));
    expect(r.params.listable).toBe(false);
    expect(r.params.ltvBps).toBe(0);
    expect(r.params.supplyCap).toBe("0");
    expect(r.params.liqThresholdBps).toBeGreaterThan(0);
    expect(r.reasons.join(" ")).toMatch(/Mint authority/);
  });

  it("keeps max LTV strictly below the threshold even when the price never moves", () => {
    const flat = Array.from({ length: 90 * 24 }, (_, i) => ({ ts: 1_700_000_000 + i * 3600, c: 1 }));
    const p = computeParams(inputs({ closes: flat })).params;
    expect(p.listable).toBe(true);
    expect(p.ltvBps).toBeLessThan(p.liqThresholdBps);
  });

  it("short history and thin depth are not listable", () => {
    expect(computeParams(inputs({ closes: walk(10, 0.01) })).params.listable).toBe(false);
    expect(computeParams(inputs({ pools: [{ address: "A", reserveUsd: 100_000 }] })).params.listable).toBe(false);
  });

  it("haircuts concentrated tokens", () => {
    const spread = computeParams(inputs()).params;
    const held = computeParams(inputs({ token: { mintAuthority: null, freezeAuthority: null, top10Pct: 65, holdersCount: 1 } }));
    expect(held.metrics.concentration).toBeCloseTo(0.8);
    expect(held.params.ltvBps).toBeLessThan(spread.ltvBps);
    expect(held.reasons.join(" ")).toMatch(/Top 10 holders own 65.0%/);
  });

  it("ignores everything after asOf, so the replay can't see the future", () => {
    const all = walk(120, 0.01);
    const cut = all[90 * 24 - 1]!.ts;
    const a = computeParams(inputs({ closes: all, asOf: cut }));
    const b = computeParams(inputs({ closes: all.filter((c) => c.ts <= cut), asOf: cut }));
    expect(a).toEqual(b);
    expect(inputsHash(inputs({ closes: all, asOf: cut }))).toBe(inputsHash(inputs({ closes: all.filter((c) => c.ts <= cut), asOf: cut })));
  });
});

describe("history window", () => {
  it("reads only the last 90 days, so a year of history gives the same answer as 90 days", () => {
    const year = walk(365, 0.01, 9);
    const asOf = year.at(-1)!.ts;
    const recent = year.filter((c) => c.ts > asOf - 90 * 86_400);
    expect(computeParams(inputs({ closes: year }))).toEqual(computeParams(inputs({ closes: recent })));
    expect(inputsHash(inputs({ closes: year }))).toBe(inputsHash(inputs({ closes: recent })));
    expect(snapshotInputs(inputs({ closes: year })).closes.n).toBe(90 * 24);
  });
});

describe("snapshot hash", () => {
  it("is stable and changes when any close changes", () => {
    const i = inputs();
    expect(inputsHash(i)).toBe(inputsHash(structuredClone(i)));
    expect(inputsHash(i)).toMatch(/^[0-9a-f]{64}$/);
    const j = structuredClone(i);
    j.closes[500]!.c *= 1.0001;
    expect(inputsHash(j)).not.toBe(inputsHash(i));
    expect(snapshotInputs(i).closes.n).toBe(90 * 24);
  });

  it("does not depend on key order", () => {
    const i = inputs();
    const reordered = { ...i, token: { holdersCount: 100_000, top10Pct: 10, freezeAuthority: null, mintAuthority: null } };
    expect(inputsHash(reordered)).toBe(inputsHash(i));
  });
});

describe("toBaseUnits", () => {
  it("floors, scales and caps at u64", () => {
    expect(toBaseUnits(12.9, 6)).toBe("12000000");
    expect(toBaseUnits(0, 6)).toBe("0");
    expect(toBaseUnits(NaN, 6)).toBe("0");
    expect(toBaseUnits(1e30, 9)).toBe(((1n << 64n) - 1n).toString());
  });
});
