import type pg from "pg";
import type { CoinGecko, Timeframe } from "@riskdesk/cg";
import { BACKFILL_DAYS, HISTORY_POOL_RANK } from "../assets.js";

/**
 * Fetch candles each ranked pool is missing, from its latest stored candle
 * (or BACKFILL_DAYS ago) up to now. First run backfills; later runs append.
 */
export async function syncCandles(db: pg.Pool, cg: CoinGecko, timeframe: Timeframe = "hour") {
  const { rows } = await db.query<{ address: string; mint: string; last: Date | null }>(
    `SELECT p.address, p.mint, max(c.ts) AS last
       FROM pools p LEFT JOIN candles c ON c.pool = p.address AND c.timeframe = $1
      WHERE p.rank <= $2
      GROUP BY p.address, p.mint`,
    [timeframe, HISTORY_POOL_RANK],
  );

  let total = 0;
  const floor = Math.floor(Date.now() / 1000) - BACKFILL_DAYS * 86_400;
  for (const r of rows) {
    const since = r.last ? Math.floor(r.last.getTime() / 1000) : floor;
    const candles = await cg.ohlcv(r.address, r.mint, timeframe, since);
    if (candles.length === 0) continue;

    // One multi-row insert per pool; numbers are bound, never interpolated.
    const values: unknown[] = [];
    const tuples = candles.map((c, i) => {
      values.push(r.address, timeframe, new Date(c.ts * 1000), c.o, c.h, c.l, c.c, c.v);
      const b = i * 8;
      return `($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6},$${b + 7},$${b + 8})`;
    });
    await db.query(
      `INSERT INTO candles (pool, timeframe, ts, o, h, l, c, v) VALUES ${tuples.join(",")}
       ON CONFLICT (pool, timeframe, ts) DO UPDATE SET o = EXCLUDED.o, h = EXCLUDED.h, l = EXCLUDED.l, c = EXCLUDED.c, v = EXCLUDED.v`,
      values,
    );
    total += candles.length;
  }
  return total;
}
