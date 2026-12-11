import type pg from "pg";
import type { CoinGecko, Pool } from "@riskdesk/cg";
import { DEFAULT_CONFIG } from "@riskdesk/engine";
import { BACKFILL_DAYS, HISTORY_POOL_RANK, MIN_POOL_AGE_DAYS, MIN_POOL_RESERVE_USD, MIN_POOL_TURNOVER, POOLS_PER_MINT } from "../assets.js";

/** Pick the deepest pools for each mint and store them ranked. Run on add, then daily. */
export async function discoverPools(db: pg.Pool, cg: CoinGecko, mints: string[]) {
  const picked: Record<string, Pool[]> = {};
  for (const mint of mints) {
    const all = (await cg.tokenPools(mint))
      .filter((p) => p.reserveUsd >= MIN_POOL_RESERVE_USD)
      .filter((p) => (p.volume24hUsd ?? 0) >= MIN_POOL_TURNOVER * p.reserveUsd)
      .filter((p) => p.createdAt == null || Date.parse(p.createdAt) <= Date.now() - MIN_POOL_AGE_DAYS * 86_400_000)
      .filter((p) => p.baseMint === mint || p.quoteMint === mint);
    const pools = all.slice(0, POOLS_PER_MINT);

    // If every deep pool is newer than the history window, also keep the deepest older one for
    // prices: one with the full year if there is one, else one with the model's 90 days.
    const olderThan = (days: number) => (p: Pool) =>
      p.createdAt != null && Date.parse(p.createdAt) <= Date.now() - days * 86_400_000;
    const rest = all.slice(POOLS_PER_MINT);
    const year = olderThan(BACKFILL_DAYS);
    const model = olderThan(DEFAULT_CONFIG.historyDays);
    const history = !pools.some(year) && rest.find(year) ? rest.find(year)
      : !pools.some(model) ? rest.find(model)
      : undefined;
    if (history) pools.push(history);
    picked[mint] = pools;

    for (const [i, p] of pools.entries()) {
      await db.query(
        `INSERT INTO pools (address, mint, name, dex, base_mint, quote_mint, reserve_usd, volume_24h_usd, created_at, rank, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, now())
         ON CONFLICT (address) DO UPDATE SET reserve_usd = $7, volume_24h_usd = $8, rank = $10, updated_at = now()`,
        [p.address, mint, p.name, p.dex, p.baseMint, p.quoteMint, p.reserveUsd, p.volume24hUsd, p.createdAt, i < POOLS_PER_MINT ? i + 1 : HISTORY_POOL_RANK],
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
