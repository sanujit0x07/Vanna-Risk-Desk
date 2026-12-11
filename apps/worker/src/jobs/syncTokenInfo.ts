import type pg from "pg";
import type { CoinGecko } from "@riskdesk/cg";

/** Daily: mint/freeze authority, GT score and holder concentration (H in the model). */
export async function syncTokenInfo(db: pg.Pool, cg: CoinGecko, mints: string[]) {
  for (const mint of mints) {
    const i = await cg.tokenInfo(mint);
    let top10 = i.top10Pct;
    if (top10 == null) {
      const holders = await cg.topHolders(mint).catch(() => []);
      if (holders.length) top10 = holders.slice(0, 10).reduce((s, h) => s + h.pct, 0);
    }
    await db.query(
      `INSERT INTO token_info (mint, mint_authority, freeze_authority, gt_score, holders_count, top10_pct, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6, now())
       ON CONFLICT (mint) DO UPDATE SET mint_authority = $2, freeze_authority = $3, gt_score = $4,
         holders_count = $5, top10_pct = $6, updated_at = now()`,
      [mint, i.mintAuthority, i.freezeAuthority, i.gtScore, i.holdersCount, top10],
    );
  }
}
