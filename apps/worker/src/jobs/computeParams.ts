import type pg from "pg";
import { computeParams, snapshotInputs, sha256, type EngineInputs, type EngineResult } from "@riskdesk/engine";
import { ASSETS, BACKFILL_DAYS, HISTORY_POOL_RANK, POOLS_PER_MINT } from "../assets.js";

/** Load what the engine needs for one mint from Postgres, as of now. */
export async function loadInputs(db: pg.Pool, mint: string): Promise<EngineInputs | null> {
  const a = await db.query<{ symbol: string; decimals: number }>(`SELECT symbol, decimals FROM assets WHERE mint = $1`, [mint]);
  const asset = a.rows[0];
  if (!asset) return null;

  const asOf = Math.floor(Date.now() / 3_600_000) * 3600; // top of the hour, unix seconds
  const from = asOf - BACKFILL_DAYS * 86_400;

  // Kept pools with their hourly candle count in the window.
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
  // Prices from the pool with the longest history; the deepest wins a tie.
  const pricePool = [...p.rows].sort((a, b) => b.n - a.n || a.rank - b.rank)[0];
  if (!pricePool || depthPools.length === 0) return null;

  const c = await db.query<{ ts: Date; c: string }>(
    `SELECT ts, c FROM candles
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
    pricePool: pricePool.address,
    closes: c.rows.map((r) => ({ ts: Math.floor(r.ts.getTime() / 1000), c: Number(r.c) })),
    pools: depthPools.map((r) => ({ address: r.address, reserveUsd: Number(r.reserve_usd) })),
    token: {
      mintAuthority: info.mint_authority,
      freezeAuthority: info.freeze_authority,
      top10Pct: info.top10_pct == null || ignoreConcentration ? null : Number(info.top10_pct),
      holdersCount: info.holders_count == null ? null : Number(info.holders_count),
    },
  };
}

/** Hourly, after candles: run the model for every mint and store a snapshot with its inputs. */
export async function computeAllParams(db: pg.Pool, mints: string[]) {
  const out: Record<string, EngineResult & { inputsHash: string }> = {};
  for (const mint of mints) {
    const input = await loadInputs(db, mint);
    if (!input) continue;
    const result = computeParams(input);
    const inputs = snapshotInputs(input);
    const inputsHash = sha256(inputs);
    await db.query(
      `INSERT INTO snapshots (mint, ts, model_version, inputs, params, inputs_hash)
       VALUES ($1, to_timestamp($2), $3, $4, $5, $6)`,
      [mint, input.asOf, result.modelVersion, inputs, { ...result.params, metrics: result.metrics, reasons: result.reasons }, inputsHash],
    );
    out[mint] = { ...result, inputsHash };
  }
  return out;
}
