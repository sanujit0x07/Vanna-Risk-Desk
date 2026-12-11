import { drop99, hourlyReturns, stdev } from "./stats.js";
import type { EngineInputs, EngineResult, Metrics } from "./types.js";

export const MODEL_VERSION = "rd-0.1.0";

export interface ModelConfig {
  /** Hours from the threshold being crossed to the position being fully liquidated, under stress. */
  liqHorizonHours: number;
  /** Hours a liquidator holds seized tokens before selling them. */
  bonusHorizonHours: number;
  /** Days of history the model reads, ending at asOf. Older closes are ignored. */
  historyDays: number;
  /** Days of hourly returns used for sigma. */
  sigmaWindowDays: number;
  /** Less history than this and the token is not listable. */
  minHistoryDays: number;
  /** Less combined pool depth than this (USD) and the token is not listable. */
  minDepthUsd: number;
  /** Gas, DEX fees and liquidator margin, as a fraction of the seized value. */
  feeBuffer: number;
  bonusMin: number;
  bonusMax: number;
  /** Bonus = feeBuffer + bonusVolMult · drop99 over the bonus horizon, before clamping. */
  bonusVolMult: number;
  /** Share of all supplied collateral assumed to be liquidated in one stress event. */
  stressLiquidatedShare: number;
  /** Top-10 holder share (0–1) allowed before the concentration haircut starts. */
  concentrationFree: number;
  /** Haircut per unit of top-10 share above the free level. */
  concentrationSlope: number;
  /** The haircut never cuts below this multiplier. */
  concentrationFloor: number;
  /** A max LTV below this isn't worth listing. */
  minLtv: number;
  maxLtv: number;
  maxThreshold: number;
}

export const DEFAULT_CONFIG: ModelConfig = {
  liqHorizonHours: 24,
  bonusHorizonHours: 1,
  historyDays: 90,
  sigmaWindowDays: 30,
  minHistoryDays: 30,
  minDepthUsd: 250_000,
  feeBuffer: 0.01,
  bonusMin: 0.04,
  bonusMax: 0.15,
  bonusVolMult: 1.5,
  stressLiquidatedShare: 0.5,
  concentrationFree: 0.25,
  concentrationSlope: 0.5,
  concentrationFloor: 0.75,
  minLtv: 0.1,
  maxLtv: 0.85,
  maxThreshold: 0.9,
};

/** The closes the model reads: positive, within `historyDays` before asOf, none after it. */
export function usedCloses(input: Pick<EngineInputs, "closes" | "asOf">, config: Partial<ModelConfig> = {}) {
  const from = input.asOf - (config.historyDays ?? DEFAULT_CONFIG.historyDays) * 86_400;
  return input.closes.filter((c) => c.ts > from && c.ts <= input.asOf && c.c > 0);
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const bps = (x: number) => Math.round(x * 10_000);
/** Bps rounded down, so rounding never makes a number less safe. */
const bpsDown = (x: number) => Math.floor(x * 10_000 + 1e-9);

/**
 * USD of the token that can be sold into pools of combined depth `depthUsd`
 * before the average execution price is `slip` below spot. Constant-product
 * approximation: half of a pool's reserve is the token side, and selling x
 * into a side of size X fills at X / (X + x) of spot.
 */
export function sellableUsd(depthUsd: number, slip: number): number {
  if (slip <= 0) return 0;
  return ((depthUsd / 2) * slip) / (1 - slip);
}

/**
 * Turn one token's market data into lending parameters.
 *
 * 1. Bonus pays the liquidator's costs plus a 1-in-100 move while they hold the tokens.
 * 2. Liquidation threshold: a position liquidated at the threshold stays solvent after a
 *    1-in-100 fall over the liquidation horizon and the bonus paid out:
 *    LT = (1 − D₉₉) / (1 + bonus).
 * 3. Max LTV: a fresh loan at max LTV takes the same 1-in-100 fall before it can be
 *    liquidated: LTV = LT · (1 − D₉₉).
 * 4. Supply cap: if a stress event liquidates `stressLiquidatedShare` of all supply at once,
 *    the slippage selling it stays inside what the bonus leaves after fees.
 * 5. Holder concentration haircuts LTV, threshold and cap.
 * 6. Hard gates (mint or freeze authority, short history, thin depth) make it not listable:
 *    LTV and cap go to 0, threshold and bonus stay so existing positions can still be closed.
 *
 * Pure: same inputs, same output. The replay calls it with history cut at each past hour.
 */
export function computeParams(input: EngineInputs, config: Partial<ModelConfig> = {}): EngineResult {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  const reasons: string[] = [];

  const closes = usedCloses(input, cfg);
  const last = closes.at(-1);
  const priceUsd = last?.c ?? 0;
  const historyDays = closes.length ? (closes.at(-1)!.ts - closes[0]!.ts) / 86_400 : 0;

  const sigmaFrom = input.asOf - cfg.sigmaWindowDays * 86_400;
  const sigmaHourly = stdev(hourlyReturns(closes.filter((c) => c.ts >= sigmaFrom)));
  const sigma = Number.isFinite(sigmaHourly) ? sigmaHourly : 0;

  const drop99Liq = closes.length > 1 ? drop99(closes, cfg.liqHorizonHours, sigma) : 1;
  const drop99Bonus = closes.length > 1 ? drop99(closes, cfg.bonusHorizonHours, sigma) : 1;
  const depthUsd = input.pools.reduce((s, p) => s + Math.max(0, p.reserveUsd), 0);

  // 1. Bonus
  const rawBonus = cfg.feeBuffer + cfg.bonusVolMult * drop99Bonus;
  const bonus = clamp(rawBonus, cfg.bonusMin, cfg.bonusMax);
  if (rawBonus > cfg.bonusMax) reasons.push(`Bonus capped at ${pct(cfg.bonusMax)}: hourly moves are larger than that covers.`);

  // 5. Concentration (worked out first, applied below)
  const top10 = input.token.top10Pct == null ? null : input.token.top10Pct / 100;
  const concentration =
    top10 == null ? 1 : clamp(1 - Math.max(0, top10 - cfg.concentrationFree) * cfg.concentrationSlope, cfg.concentrationFloor, 1);
  if (top10 == null) reasons.push("Holder concentration not used: no haircut applied.");
  else if (concentration < 1) reasons.push(`Top 10 holders own ${pct(top10)}: parameters cut by ${pct(1 - concentration)}.`);

  // 2–3. Threshold and LTV
  const threshold = Math.min(cfg.maxThreshold, ((1 - drop99Liq) / (1 + bonus)) * concentration);
  const ltv = Math.min(cfg.maxLtv, threshold * (1 - drop99Liq));

  // 4. Supply cap
  const capUsd = (sellableUsd(depthUsd, bonus - cfg.feeBuffer) / cfg.stressLiquidatedShare) * concentration;

  // 6. Gates
  if (input.token.mintAuthority) reasons.push("Mint authority is set: supply can be inflated.");
  if (input.token.freezeAuthority) reasons.push("Freeze authority is set: collateral can be frozen.");
  if (historyDays < cfg.minHistoryDays) reasons.push(`Only ${historyDays.toFixed(0)} days of price history; need ${cfg.minHistoryDays}.`);
  if (depthUsd < cfg.minDepthUsd) reasons.push(`Pool depth $${Math.round(depthUsd).toLocaleString("en-US")} is under $${cfg.minDepthUsd.toLocaleString("en-US")}.`);
  if (ltv < cfg.minLtv) reasons.push(`Max LTV ${pct(ltv)} is under the ${pct(cfg.minLtv)} floor.`);
  if (priceUsd <= 0) reasons.push("No price.");
  const listable =
    !input.token.mintAuthority &&
    !input.token.freezeAuthority &&
    historyDays >= cfg.minHistoryDays &&
    depthUsd >= cfg.minDepthUsd &&
    ltv >= cfg.minLtv &&
    priceUsd > 0;

  const metrics: Metrics = {
    priceUsd,
    candles: closes.length,
    historyDays,
    sigmaHourly: sigma,
    sigmaDaily: sigma * Math.sqrt(24),
    drop99Liq,
    drop99Bonus,
    depthUsd,
    concentration,
    supplyCapUsd: listable ? capUsd : 0,
  };

  const thresholdBps = bpsDown(Math.max(0, threshold));
  return {
    modelVersion: MODEL_VERSION,
    params: {
      listable,
      // Strictly below the threshold, as the registry requires (they only meet when D₉₉ is 0).
      ltvBps: listable ? Math.min(bpsDown(ltv), thresholdBps - 1) : 0,
      liqThresholdBps: thresholdBps,
      liqBonusBps: bps(bonus),
      supplyCap: listable ? toBaseUnits(capUsd / priceUsd, input.decimals) : "0",
    },
    metrics,
    reasons,
  };
}

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

/** Whole tokens → base units, rounded down, as a u64 decimal string. */
export function toBaseUnits(tokens: number, decimals: number): string {
  if (!(tokens > 0) || !Number.isFinite(tokens)) return "0";
  const whole = BigInt(Math.floor(tokens));
  const max = (1n << 64n) - 1n;
  const units = whole * 10n ** BigInt(decimals);
  return (units > max ? max : units).toString();
}
