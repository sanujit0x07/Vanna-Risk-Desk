/**
 * Starting universe: the Solana collateral list from Vanna.
 * Mints and decimals are as given; check each on Solscan before mainnet.
 */
export interface AssetSeed {
  mint: string;
  symbol: string;
  decimals: number;
  kind: "token" | "stable";
  /**
   * Skip the holder-concentration haircut. For wSOL the top holders are pools and
   * programs wrapping SOL, which says nothing about who owns SOL.
   */
  ignoreConcentration?: boolean;
}

export const ASSETS: AssetSeed[] = [
  { symbol: "USDC", mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", decimals: 6, kind: "stable" },
  { symbol: "USDT", mint: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", decimals: 6, kind: "stable" },
  { symbol: "SOL", mint: "So11111111111111111111111111111111111111112", decimals: 9, kind: "token", ignoreConcentration: true },
  { symbol: "BOME", mint: "ukHH6c7mMyiWCf1b9pnWe25TSpkDDt3H5pQZgZ74J82", decimals: 6, kind: "token" },
  { symbol: "WIF", mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", decimals: 6, kind: "token" },
  { symbol: "JUP", mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", decimals: 6, kind: "token" },
  { symbol: "POPCAT", mint: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr", decimals: 9, kind: "token" },
];

/** Pools kept per mint for depth (ranks 1..N). Depth sums all of them. */
export const POOLS_PER_MINT = 3;
/**
 * Rank given to an extra pool kept only for price history, when none of the deepest
 * pools is BACKFILL_DAYS old (SOL's deepest pools are often days old). Volatility
 * comes from whichever kept pool has the most hourly candles, deepest first on ties.
 */
export const HISTORY_POOL_RANK = POOLS_PER_MINT + 1;
/** Ignore dust pools when picking the top ones. */
export const MIN_POOL_RESERVE_USD = 10_000;
/**
 * Ignore pools whose reported reserves barely trade: 24h volume under this share of reserves.
 * Inflated pools (SOL had new MONERO/SOL pools reporting $0.9–1.8B each) turn over 0–1.3% a day
 * on a few hundred trades; real pools turn over 4% and up. Without this they set depth and the
 * supply cap. Unknown volume counts as none.
 */
export const MIN_POOL_TURNOVER = 0.02;
/**
 * Ignore pools younger than this. Wash-traded pools pass the turnover check (SOL also had a run of
 * ~$11–14M pools against new tokens, each days old, with a few hundred trades), and a pool's
 * reserves haven't been tested until it has lived through some trading. Unknown age is kept.
 */
export const MIN_POOL_AGE_DAYS = 7;
/**
 * Hourly history kept. The model reads the last 90 days of it (its `historyDays`);
 * the replay walks the whole year, so it covers real crashes.
 */
export const BACKFILL_DAYS = 365;
