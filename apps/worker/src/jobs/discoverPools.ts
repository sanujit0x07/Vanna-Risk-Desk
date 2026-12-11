import type pg from "pg";
import type { CoinGecko, Pool } from "@riskdesk/cg";
import { MIN_POOL_RESERVE_USD, POOLS_PER_MINT } from "../assets.js";

/** Pick the deepest pools for each mint and store them ranked. Run on add, then daily. */
export async function discoverPools(db: pg.Pool, cg: CoinGecko, mints: string[]) {
  const picked: Record<string, Pool[]> = {};
  for (const mint of mints) {
    const pools = (await cg.tokenPools(mint))
      .filter((p) => p.reserveUsd >= MIN_POOL_RESERVE_USD)
      .filter((p) => p.baseMint === mint || p.quoteMint === mint)
      .slice(0, POOLS_PER_MINT);
    picked[mint] = pools;

    for (const [i, p] of pools.entries()) {
      await db.query(
        `INSERT INTO pools (address, mint, name, dex, base_mint, quote_mint, reserve_usd, volume_24h_usd, created_at, rank, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, now())
         ON CONFLICT (address) DO UPDATE SET reserve_usd = $7, volume_24h_usd = $8, rank = $10, updated_at = now()`,
        [p.address, mint, p.name, p.dex, p.baseMint, p.quoteMint, p.reserveUsd, p.volume24hUsd, p.createdAt, i + 1],
      );
    }
    // Pools that fell out of the top N keep their history but lose their rank.
    await db.query(
      `UPDATE pools SET rank = 99 WHERE mint = $1 AND NOT (address = ANY($2::text[]))`,
      [mint, pools.map((p) => p.address)],
    );
  }
  return picked;
}
