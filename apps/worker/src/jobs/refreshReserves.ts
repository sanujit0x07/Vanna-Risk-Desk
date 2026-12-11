import type pg from "pg";
import type { CoinGecko } from "@riskdesk/cg";

/** Hourly: current reserves for every ranked pool, plus a row in reserve history. */
export async function refreshReserves(db: pg.Pool, cg: CoinGecko) {
  const { rows } = await db.query<{ address: string }>(`SELECT address FROM pools WHERE rank <= 10`);
  const pools = await cg.pools(rows.map((r) => r.address));
  const ts = new Date(Math.floor(Date.now() / 3_600_000) * 3_600_000); // top of the hour
  for (const p of pools) {
    await db.query(`UPDATE pools SET reserve_usd = $2, volume_24h_usd = $3, updated_at = now() WHERE address = $1`, [
      p.address,
      p.reserveUsd,
      p.volume24hUsd,
    ]);
    await db.query(
      `INSERT INTO pool_reserves (pool, ts, reserve_usd) VALUES ($1,$2,$3)
       ON CONFLICT (pool, ts) DO UPDATE SET reserve_usd = $3`,
      [p.address, ts, p.reserveUsd],
    );
  }
  return pools.length;
}
