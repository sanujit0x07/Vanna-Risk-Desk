import { computeParams, DEFAULT_CONFIG, type ModelConfig } from "./model.js";
import type { EngineInputs } from "./types.js";

/** One hourly candle, priced in USD per token. */
export interface Ohlc {
  ts: number;
  o: number;
  h: number;
  l: number;
  c: number;
}

export interface ReplayInputs {
  mint: string;
  symbol: string;
  decimals: number;
  pricePool: string;
  /** Hourly candles, oldest first. */
  candles: Ohlc[];
  /** Combined pool depth (USD) at each candle's hour, same length as candles. */
  depthUsd: number[];
  /** Today's token info. GeckoTerminal keeps no history of it, so it is used for every hour. */
  token: EngineInputs["token"];
}

/** A fixed rule, as a lender without a risk model would set it. */
export interface FixedPolicy {
  kind: "fixed";
  name: string;
  ltv: number;
  threshold: number;
}

/** Risk Desk: the model rerun every hour on the history up to that hour. */
export interface RiskDeskPolicy {
  kind: "riskdesk";
  name: string;
  config?: Partial<ModelConfig>;
}

export type Policy = FixedPolicy | RiskDeskPolicy;

export const NAIVE_75: FixedPolicy = { kind: "fixed", name: "Flat 75% LTV", ltv: 0.75, threshold: 0.8 };
export const RISK_DESK: RiskDeskPolicy = { kind: "riskdesk", name: "Risk Desk" };

/** How borrowers and liquidators behave. Same for every policy, so only the parameters differ. */
export interface MarketConfig {
  /** Each hour, borrowers bring collateral worth this share of pool depth. */
  demandShareOfDepth: number;
  /** Loans that aren't liquidated are repaid after this many hours. */
  loanLifeHours: number;
  /** Hours from the threshold being crossed to the collateral being sold. */
  liqDelayHours: number;
  /** Days of history before the replay starts, so the model has data to work with. */
  warmupDays: number;
}

export const DEFAULT_MARKET: MarketConfig = {
  demandShareOfDepth: 0.002,
  loanLifeHours: 168,
  liqDelayHours: 1,
  warmupDays: 30,
};

export interface ReplayPoint {
  ts: number;
  price: number;
  /** Debt outstanding at the end of the hour. */
  openDebtUsd: number;
  /** Bad debt so far. */
  badDebtUsd: number;
  ltvBps: number;
  thresholdBps: number;
}

export interface ReplaySummary {
  policy: string;
  /** Total borrowed over the replay. */
  originatedUsd: number;
  peakOpenDebtUsd: number;
  avgOpenDebtUsd: number;
  liquidations: number;
  liquidatedDebtUsd: number;
  badDebtUsd: number;
  /** Bad debt per dollar lent. */
  badDebtRate: number;
  /** Hours in which new loans were refused because the supply cap was full. */
  hoursAtCap: number;
  worstHour: { ts: number; badDebtUsd: number } | null;
}

export interface ReplayResult {
  summary: ReplaySummary;
  series: ReplayPoint[];
}

interface Loan {
  tokens: number;
  debt: number;
  openedAt: number;
}

/**
 * Replay one policy over history, hour by hour.
 *
 * Each hour borrowers bring collateral worth `demandShareOfDepth` of pool depth and borrow
 * the most the policy allows (worst case: everyone at max LTV, nobody tops up). The supply
 * cap, if any, turns away what doesn't fit. A loan is liquidated when the hour's low takes
 * it to the threshold. After `liqDelayHours` its collateral is sold at the lower of the
 * liquidation price and that hour's close, and every loan liquidated in the same hour is
 * sold together, so a crowded exit pays for its own price impact (constant-product, half
 * the depth on the token side). Whatever the sale doesn't cover is bad debt.
 *
 * For Risk Desk the model reruns every hour on candles up to that hour only, and open loans
 * follow the current threshold, as they would reading the registry.
 */
export function replay(input: ReplayInputs, policy: Policy, market: Partial<MarketConfig> = {}): ReplayResult {
  const m = { ...DEFAULT_MARKET, ...market };
  const { candles, depthUsd } = input;
  if (candles.length !== depthUsd.length) throw new Error("candles and depthUsd must be the same length");
  const start = candles.length ? candles[0]!.ts + m.warmupDays * 86_400 : 0;

  let loans: Loan[] = [];
  /** Liquidated loans waiting to be sold, by the candle index they sell at. */
  const pending = new Map<number, { l: Loan; liqPrice: number }[]>();
  const series: ReplayPoint[] = [];
  let originated = 0;
  let liquidations = 0;
  let liquidatedDebt = 0;
  let badDebt = 0;
  let hoursAtCap = 0;
  let worstHour: ReplaySummary["worstHour"] = null;
  let sumOpen = 0;
  let peakOpen = 0;

  for (let i = 0; i < candles.length; i++) {
    const k = candles[i]!;
    if (k.ts < start) continue;
    const depth = depthUsd[i]!;

    // Parameters in force this hour, from what was known at the start of it.
    let ltv: number;
    let threshold: number;
    let capTokens = Infinity;
    if (policy.kind === "fixed") {
      ltv = policy.ltv;
      threshold = policy.threshold;
    } else {
      const prev = candles[i - 1];
      const r = computeParams(
        {
          mint: input.mint,
          symbol: input.symbol,
          decimals: input.decimals,
          asOf: prev ? prev.ts : k.ts,
          pricePool: input.pricePool,
          closes: trailing(candles, i, policy.config?.historyDays ?? DEFAULT_CONFIG.historyDays),
          pools: [{ address: input.pricePool, reserveUsd: depthUsd[i - 1] ?? depth }],
          token: input.token,
        },
        policy.config,
      );
      ltv = r.params.ltvBps / 10_000;
      threshold = r.params.liqThresholdBps / 10_000;
      capTokens = r.metrics.priceUsd > 0 ? r.metrics.supplyCapUsd / r.metrics.priceUsd : 0;
    }

    // 1. Repay loans that reached the end of their life.
    loans = loans.filter((l) => k.ts - l.openedAt < m.loanLifeHours * 3600);

    // 2. Liquidate what this hour's low reaches; queue the sale.
    const keep: Loan[] = [];
    for (const l of loans) {
      const liqPrice = threshold > 0 ? l.debt / (l.tokens * threshold) : Infinity;
      if (k.l <= liqPrice) {
        const at = Math.min(i + m.liqDelayHours, candles.length - 1);
        (pending.get(at) ?? pending.set(at, []).get(at)!).push({ l, liqPrice });
        liquidations++;
        liquidatedDebt += l.debt;
      } else keep.push(l);
    }
    loans = keep;

    // 3. Sell what is due this hour, all together.
    const due = pending.get(i);
    if (due) {
      pending.delete(i);
      let hourBad = 0;
      const sold = due.map(({ l, liqPrice }) => ({ l, px: Math.min(liqPrice, k.c) }));
      const grossUsd = sold.reduce((s, x) => s + x.l.tokens * x.px, 0);
      const side = depth / 2;
      const fill = side > 0 ? side / (side + grossUsd) : 0; // share of spot the crowd gets
      for (const { l, px } of sold) hourBad += Math.max(0, l.debt - l.tokens * px * fill);
      badDebt += hourBad;
      if (hourBad > 0 && (!worstHour || hourBad > worstHour.badDebtUsd)) worstHour = { ts: k.ts, badDebtUsd: hourBad };
    }

    // 4. New loans at the open, up to the cap.
    if (ltv > 0 && k.o > 0) {
      const openTokens = loans.reduce((s, l) => s + l.tokens, 0);
      const want = (m.demandShareOfDepth * depth) / k.o;
      const room = Math.max(0, capTokens - openTokens);
      const tokens = Math.min(want, room);
      if (tokens < want) hoursAtCap++;
      if (tokens > 0) {
        const debt = tokens * k.o * ltv;
        loans.push({ tokens, debt, openedAt: k.ts });
        originated += debt;
      }
    }

    const openDebt = loans.reduce((s, l) => s + l.debt, 0);
    sumOpen += openDebt;
    peakOpen = Math.max(peakOpen, openDebt);
    series.push({
      ts: k.ts,
      price: k.c,
      openDebtUsd: openDebt,
      badDebtUsd: badDebt,
      ltvBps: Math.round(ltv * 10_000),
      thresholdBps: Math.round(threshold * 10_000),
    });
  }

  return {
    summary: {
      policy: policy.name,
      originatedUsd: originated,
      peakOpenDebtUsd: peakOpen,
      avgOpenDebtUsd: series.length ? sumOpen / series.length : 0,
      liquidations,
      liquidatedDebtUsd: liquidatedDebt,
      badDebtUsd: badDebt,
      badDebtRate: originated > 0 ? badDebt / originated : 0,
      hoursAtCap,
      worstHour,
    },
    series,
  };
}

/** Closes of the `days` before candle i (exclusive): what the model could have seen at that hour. */
function trailing(candles: Ohlc[], i: number, days: number) {
  const from = (candles[i]?.ts ?? 0) - days * 86_400;
  let lo = i;
  while (lo > 0 && candles[lo - 1]!.ts > from) lo--;
  return candles.slice(lo, i).map((x) => ({ ts: x.ts, c: x.c }));
}

/**
 * Pool depth at a past hour, when only today's is known. With liquidity held constant, a
 * constant-product pool's USD value moves with the square root of the token's price.
 */
export function estimateDepth(depthNowUsd: number, priceNow: number, priceThen: number): number {
  if (!(priceNow > 0) || !(priceThen > 0)) return depthNowUsd;
  return depthNowUsd * Math.sqrt(priceThen / priceNow);
}
