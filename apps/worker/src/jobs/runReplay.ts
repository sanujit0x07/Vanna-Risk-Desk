import type pg from "pg";
import {
  DEFAULT_MARKET,
  estimateDepth,
  MODEL_VERSION,
  NAIVE_75,
  replay,
  RISK_DESK,
  sha256,
  type MarketConfig,
  type ReplayInputs,
  type ReplayResult,
} from "@riskdesk/engine";
import { loadMarket, type Market } from "../market.js";

/**
 * Depth at each candle's hour: the stored reserve history where every depth pool has a row
 * for that hour, otherwise today's depth scaled by √(price then / price now).
 */
async function depthSeries(db: pg.Pool, m: Market) {
  const pools = m.depthPools.map((p) => p.address);
  const { rows } = await db.query<{ ts: Date; total: string }>(
    `SELECT ts, sum(reserve_usd) AS total FROM pool_reserves
      WHERE pool = ANY($1::text[]) GROUP BY ts HAVING count(*) = $2`,
    [pools, pools.length],
  );
  const stored = new Map(rows.map((r) => [Math.floor(r.ts.getTime() / 1000), Number(r.total)]));
  const now = m.depthPools.reduce((s, p) => s + p.reserveUsd, 0);
  const priceNow = m.candles.at(-1)?.c ?? 0;
  let fromHistory = 0;
  const depth = m.candles.map((k) => {
    const v = stored.get(k.ts);
    if (v != null) {
      fromHistory++;
      return v;
    }
    return estimateDepth(now, priceNow, k.c);
  });
  return { depth, fromHistory, estimated: depth.length - fromHistory };
}

export interface ReplayOutcome {
  symbol: string;
  naive: ReplayResult["summary"];
  riskDesk: ReplayResult["summary"];
  hours: number;
  depthFromHistory: number;
  inputsHash: string;
}

/** Replay the flat 75% rule and Risk Desk over each mint's stored history; store and return the results. */
export async function runReplays(db: pg.Pool, mints: string[], market: Partial<MarketConfig> = {}) {
  const mk = { ...DEFAULT_MARKET, ...market };
  const out: Record<string, ReplayOutcome> = {};
  for (const mint of mints) {
    const m = await loadMarket(db, mint);
    if (!m || m.candles.length === 0) continue;
    const d = await depthSeries(db, m);
    const input: ReplayInputs = {
      mint,
      symbol: m.symbol,
      decimals: m.decimals,
      pricePool: m.pricePool,
      candles: m.candles,
      depthUsd: d.depth,
      token: m.token,
    };
    const naive = replay(input, NAIVE_75, mk);
    const rd = replay(input, RISK_DESK, mk);
    const inputsHash = sha256({ modelVersion: MODEL_VERSION, market: mk, policies: [NAIVE_75, RISK_DESK], input });

    const series = {
      ts: rd.series.map((p) => p.ts),
      price: rd.series.map((p) => p.price),
      naive: {
        openDebtUsd: naive.series.map((p) => round(p.openDebtUsd)),
        badDebtUsd: naive.series.map((p) => round(p.badDebtUsd)),
      },
      riskDesk: {
        openDebtUsd: rd.series.map((p) => round(p.openDebtUsd)),
        badDebtUsd: rd.series.map((p) => round(p.badDebtUsd)),
        ltvBps: rd.series.map((p) => p.ltvBps),
        thresholdBps: rd.series.map((p) => p.thresholdBps),
      },
    };
    await db.query(
      `INSERT INTO replay_runs (mint, model_version, market, summary, series, inputs_hash)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        mint,
        MODEL_VERSION,
        { ...mk, pricePool: m.pricePool, depthHoursFromHistory: d.fromHistory, depthHoursEstimated: d.estimated },
        { naive: naive.summary, riskDesk: rd.summary },
        series,
        inputsHash,
      ],
    );
    out[mint] = {
      symbol: m.symbol,
      naive: naive.summary,
      riskDesk: rd.summary,
      hours: rd.series.length,
      depthFromHistory: d.fromHistory,
      inputsHash,
    };
  }
  return out;
}

const round = (x: number) => Math.round(x * 100) / 100;
