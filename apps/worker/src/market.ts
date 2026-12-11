import type pg from "pg";
import type { EngineInputs, Ohlc } from "@riskdesk/engine";
import { ASSETS, BACKFILL_DAYS, HISTORY_POOL_RANK, POOLS_PER_MINT } from "./assets.js";

/** Everything stored about one mint that the model and the replay read. */
export interface Market {
  mint: string;
  symbol: string;
  decimals: number;
  /** Top of the current hour, unix seconds. */
  asOf: number;
  /** Ranks 1..POOLS_PER_MINT, with today's reserves. Depth is their sum. */
  depthPools: { address: string; reserveUsd: number }[];
  /** The kept pool with the most hourly candles; the deepest wins a tie. */
  pricePool: string;
  /** Hourly candles of the price pool over the last BACKFILL_DAYS, oldest first. */
  candles: Ohlc[];
  token: EngineInputs["token"];
}

export async function loadMarket(db: pg.Pool, mint: string): Promise<Market | null> {
  const a = await db.query<{ symbol: string; decimals: number }>(`SELECT symbol, decimals FROM assets WHERE mint = $1`, [mint]);
  const asset = a.rows[0];
  if (!asset) return null;

  const asOf = Math.floor(Date.now() / 3_600_000) * 3600;
  const from = asOf - BACKFILL_DAYS * 86_400;

  const p = await db.query<{ address: string; reserve_usd: string; rank: number; n: number }>(
    `SELECT p.address, p.reserve_usd, p.rank,
            (SELECT count(*)::int FROM candles c
              WHERE c.pool = p.address AND c.timeframe = 'hour'
                AND c.ts > to_timestamp($2) AND c.ts <= to_timestamp($3)) AS n
       FROM pools p
      WHERE p.mint = $1 AND p.rank <= $4
      ORDER BY p.rank`,
    [mint, from, asOf, HISTORY_POOL_RANK],
  );
  const depthPools = p.rows.filter((r) => r.rank <= POOLS_PER_MINT);
  const pricePool = [...p.rows].sort((x, y) => y.n - x.n || x.rank - y.rank)[0];
  if (!pricePool || depthPools.length === 0) return null;

  const c = await db.query<{ ts: Date; o: string; h: string; l: string; c: string }>(
    `SELECT ts, o, h, l, c FROM candles
      WHERE pool = $1 AND timeframe = 'hour' AND ts > to_timestamp($2) AND ts <= to_timestamp($3)
      ORDER BY ts`,
    [pricePool.address, from, asOf],
  );

  const t = await db.query<{ mint_authority: string | null; freeze_authority: string | null; top10_pct: string | null; holders_count: string | null }>(
    `SELECT mint_authority, freeze_authority, top10_pct, holders_count FROM token_info WHERE mint = $1`,
    [mint],
  );
  const info = t.rows[0];
  if (!info) return null; // the info job hasn't run for this mint: no authorities, no params
  const ignoreConcentration = ASSETS.find((x) => x.mint === mint)?.ignoreConcentration ?? false;

  return {
    mint,
    symbol: asset.symbol,
    decimals: asset.decimals,
    asOf,
    depthPools: depthPools.map((r) => ({ address: r.address, reserveUsd: Number(r.reserve_usd) })),
    pricePool: pricePool.address,
    candles: c.rows.map((r) => ({
      ts: Math.floor(r.ts.getTime() / 1000),
      o: Number(r.o),
      h: Number(r.h),
      l: Number(r.l),
      c: Number(r.c),
    })),
    token: {
      mintAuthority: info.mint_authority,
      freezeAuthority: info.freeze_authority,
      top10Pct: info.top10_pct == null || ignoreConcentration ? null : Number(info.top10_pct),
      holdersCount: info.holders_count == null ? null : Number(info.holders_count),
    },
  };
}
