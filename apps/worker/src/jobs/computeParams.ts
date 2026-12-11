import type pg from "pg";
import { computeParams, snapshotInputs, sha256, type EngineInputs, type EngineResult } from "@riskdesk/engine";
import { loadMarket } from "../market.js";

/** Load what the engine needs for one mint from Postgres, as of now. */
export async function loadInputs(db: pg.Pool, mint: string): Promise<EngineInputs | null> {
  const m = await loadMarket(db, mint);
  if (!m) return null;
  return {
    mint,
    symbol: m.symbol,
    decimals: m.decimals,
    asOf: m.asOf,
    pricePool: m.pricePool,
    closes: m.candles.map((k) => ({ ts: k.ts, c: k.c })),
    pools: m.depthPools,
    token: m.token,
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
