import type pg from "pg";
import type { CoinGecko, Timeframe } from "@riskdesk/cg";
import { BACKFILL_DAYS, HISTORY_POOL_RANK } from "../assets.js";

/** Rows per insert: 8 bound values each, well under Postgres's 65,535-parameter limit. */
const CHUNK = 5000;

/**
 * Fetch candles each ranked pool is missing, from its latest stored candle
 * (or BACKFILL_DAYS ago) up to now. First run backfills; later runs append.
 * With `deep`, a pool whose stored history starts more than two days after
 * BACKFILL_DAYS ago (or after the pool was created) is fetched again from the start,
 * so raising BACKFILL_DAYS fills in the older candles.
 */
export async function syncCandles(db: pg.Pool, cg: CoinGecko, timeframe: Timeframe = "hour", deep = false) {
  const { rows } = await db.query<{ address: string; mint: string; created_at: Date | null; first: Date | null; last: Date | null }>(
    `SELECT p.address, p.mint, p.created_at, min(c.ts) AS first, max(c.ts) AS last
       FROM pools p LEFT JOIN candles c ON c.pool = p.address AND c.timeframe = $1
      WHERE p.rank <= $2
      GROUP BY p.address, p.mint, p.created_at`,
    [timeframe, HISTORY_POOL_RANK],
  );

  let total = 0;
  const floor = Math.floor(Date.now() / 1000) - BACKFILL_DAYS * 86_400;
  for (const r of rows) {
    const secs = (d: Date | null) => (d ? Math.floor(d.getTime() / 1000) : null);
    const start = Math.max(floor, secs(r.created_at) ?? floor);
    const first = secs(r.first);
    const missingOld = deep && first != null && first > start + 2 * 86_400;
    const since = r.last && !missingOld ? secs(r.last)! : floor;
    const candles = await cg.ohlcv(r.address, r.mint, timeframe, since);

    // Multi-row inserts per pool; numbers are bound, never interpolated.
    for (let off = 0; off < candles.length; off += CHUNK) {
      const values: unknown[] = [];
      const tuples = candles.slice(off, off + CHUNK).map((c, i) => {
        values.push(r.address, timeframe, new Date(c.ts * 1000), c.o, c.h, c.l, c.c, c.v);
        const b = i * 8;
        return `($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6},$${b + 7},$${b + 8})`;
      });
      await db.query(
        `INSERT INTO candles (pool, timeframe, ts, o, h, l, c, v) VALUES ${tuples.join(",")}
         ON CONFLICT (pool, timeframe, ts) DO UPDATE SET o = EXCLUDED.o, h = EXCLUDED.h, l = EXCLUDED.l, c = EXCLUDED.c, v = EXCLUDED.v`,
        values,
      );
    }
    total += candles.length;
  }
  return total;
}
