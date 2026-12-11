/**
 * Starting universe: the Solana collateral list from Vanna.
 * Mints and decimals are as given; check each on Solscan before mainnet.
 */
export interface AssetSeed {
  mint: string;
  symbol: string;
  decimals: number;
  kind: "token" | "stable";
}

export const ASSETS: AssetSeed[] = [
  { symbol: "USDC", mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", decimals: 6, kind: "stable" },
  { symbol: "USDT", mint: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", decimals: 6, kind: "stable" },
  { symbol: "SOL", mint: "So11111111111111111111111111111111111111112", decimals: 9, kind: "token" },
  { symbol: "BOME", mint: "ukHH6c7mMyiWCf1b9pnWe25TSpkDDt3H5pQZgZ74J82", decimals: 6, kind: "token" },
  { symbol: "WIF", mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", decimals: 6, kind: "token" },
  { symbol: "JUP", mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", decimals: 6, kind: "token" },
  { symbol: "POPCAT", mint: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr", decimals: 9, kind: "token" },
];

/** Pools kept per mint. Volatility comes from rank 1; depth sums all of them. */
export const POOLS_PER_MINT = 3;
/** Ignore dust pools when picking the top ones. */
export const MIN_POOL_RESERVE_USD = 10_000;
/** History the engine and replay need. */
export const BACKFILL_DAYS = 90;
