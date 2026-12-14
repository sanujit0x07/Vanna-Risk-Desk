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

  // Collateral Vanna lists on its Solana fork (each has a Vanna asset config).
  { symbol: "JitoSOL", mint: "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn", decimals: 9, kind: "token", ignoreConcentration: true },
  { symbol: "JupSOL", mint: "jupSoLaHXQiZZTSfEWMTRRgpnyFm8f6sZdosWBjx93v", decimals: 9, kind: "token", ignoreConcentration: true },
  { symbol: "JupUSD", mint: "JuprjznTrTSp2UFa3ZBUFgwdAmtZCq4MQCwysN55USD", decimals: 6, kind: "stable" },
  { symbol: "phUSD", mint: "PhUsd11YkbjSaWjFncfAAmatntsjx3MgDR9B6g1ks3A", decimals: 6, kind: "stable" },
  { symbol: "CASH", mint: "CASHx9KJUStyftLFWGvEVf59SGeG9sh5FfcnZMVPCASH", decimals: 6, kind: "stable" },
  { symbol: "NVDAx", mint: "Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh", decimals: 8, kind: "token" },
  { symbol: "GOOGLx", mint: "XsCPL9dNWBMvFtTmwcCA5v3xWPSMEBCszbQdiLLq6aN", decimals: 8, kind: "token" },
  { symbol: "AAPLx", mint: "XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp", decimals: 8, kind: "token" },
  { symbol: "TSLAx", mint: "XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB", decimals: 8, kind: "token" },

  // Tokenized real-world assets on Solana: more xStocks, gold, and yield-bearing dollars.
  { symbol: "QQQx", mint: "Xs8S1uUs1zvS2p7iwtsG3b6fkhpvmwz4GYU3gWAmWHZ", decimals: 8, kind: "token" },
  { symbol: "MSTRx", mint: "XsP7xzNPvEHS1m6qfanPUGjNmdnmsLKEoNAnHjdxxyZ", decimals: 8, kind: "token" },
  { symbol: "COINx", mint: "Xs7ZdzSHLU9ftNJsii5fCeJhoRWSC32SQGzGQtePxNu", decimals: 8, kind: "token" },
  { symbol: "METAx", mint: "Xsa62P5mvPszXL1krVUnU5ar38bBSVcWAB6fmPCo5Zu", decimals: 8, kind: "token" },
  { symbol: "AMZNx", mint: "Xs3eBt7uRfJX8QUs4suhyU8p2M6DoUDrJyWBa8LLZsg", decimals: 8, kind: "token" },
  { symbol: "MSFTx", mint: "XspzcW1PRtgf6Wj92HCiZdjzKCyFekVD8P5Ueh3dRMX", decimals: 8, kind: "token" },
  { symbol: "HOODx", mint: "XsvNBAYkrDRNhA7wPHQfX3ZUXZyZLdnCQDfHZ56bzpg", decimals: 8, kind: "token" },
  { symbol: "CRCLx", mint: "XsueG8BtpquVJX9LVLLEGuViXUungE6WmK5YZ3p3bd1", decimals: 8, kind: "token" },
  { symbol: "GLDx", mint: "Xsv9hRk1z5ystj9MhnA7Lq4vjSsLwzL2nxrwmwtD3re", decimals: 8, kind: "token" },
  { symbol: "XAUt0", mint: "AymATz4TCL9sWNEEV9Kvyz45CHVhDZ6kUgjTJPzLpU9P", decimals: 6, kind: "token" },
  { symbol: "USDY", mint: "A1KLoBrKBde8Ty9qtNQUtq3C2ortoC3u7twggz7sEto6", decimals: 6, kind: "token" },
  { symbol: "syrupUSDC", mint: "AvZZF1YaZDziPY2RCK4oJrRVrbN3mTD9NL24hPeaZeUj", decimals: 6, kind: "token" },

  // Long tail: established Solana tokens.
  { symbol: "BONK", mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", decimals: 5, kind: "token" },
  { symbol: "PYTH", mint: "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3", decimals: 6, kind: "token" },
  { symbol: "RAY", mint: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", decimals: 6, kind: "token" },
  { symbol: "MEW", mint: "MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5", decimals: 5, kind: "token" },
  { symbol: "PENGU", mint: "2zMMhcVQEXDtdE6vsFS7S7D5oUodfJHE8vd1gnBouauv", decimals: 6, kind: "token" },
  { symbol: "Fartcoin", mint: "9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump", decimals: 6, kind: "token" },
  { symbol: "TRUMP", mint: "6p6xgHyF7AeE6TZkSmFsko444wqoP15icUSqi2jfGiPN", decimals: 6, kind: "token" },
  { symbol: "RENDER", mint: "rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof", decimals: 8, kind: "token" },
  { symbol: "HNT", mint: "hntyVP6YFm1Hg25TN9WGLqM12b8TQmcknKrdu1oxWux", decimals: 8, kind: "token" },
  { symbol: "W", mint: "85VBFQZC9TZkfaptBWjvUw7YbZjy52A6mjtPGjstQAmQ", decimals: 6, kind: "token" },
  { symbol: "ORCA", mint: "orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE", decimals: 6, kind: "token" },
  { symbol: "KMNO", mint: "KMNo3nJsBXfcpJTVhZcXLW7RmTwTt4GVFE7suUBo9sS", decimals: 6, kind: "token" },
  { symbol: "TNSR", mint: "TNSRxcUxoT9xBG3de7PiJyTDYu7kskLqcpddxnEJAS6", decimals: 9, kind: "token" },
  { symbol: "CLOUD", mint: "CLoUDKc4Ane7HeQcPpE3YHnznRxhMimJ4MyaUqyHFzAu", decimals: 9, kind: "token" },
  { symbol: "GIGA", mint: "63LfDmNb3MQ8mw9MtZ2To9bEA2M71kZUUGq5tiJxcqj9", decimals: 5, kind: "token" },
  { symbol: "PNUT", mint: "2qEHjDLDLbuBgRYvsxhc5D6uDWAivNFZGan56P1tpump", decimals: 6, kind: "token" },
  { symbol: "GOAT", mint: "CzLSujWBLFsSjncfkh59rUFqvafWcY5tzedWJSuypump", decimals: 6, kind: "token" },
  { symbol: "AI16Z", mint: "HeLp6NuQkmYB4pYWo2zYs22mESHXPQYzXbB8n4V98jwC", decimals: 9, kind: "token" },

  // Long tail: trending on Solana on 2026-12-11, mostly days or weeks old. The model should refuse most.
  { symbol: "Punch", mint: "NV2RYH954cTJ3ckFUpvfqaQXU4ARqqDH3562nFSpump", decimals: 6, kind: "token" },
  { symbol: "CATE", mint: "Ai66LHZG9MCzg1WKdawwqduVAXpNDUuV8M3uyq5ppump", decimals: 6, kind: "token" },
  { symbol: "STONK", mint: "6GmAFSYs4gk3FDao5FzzySQpPZaWsa4rUJHacpMpUNgx", decimals: 9, kind: "token" },
  { symbol: "CLAUDIA", mint: "2j5SaS7xy776qCBpyPQbZjyQSAtKiFgrwjfErthnW2ZM", decimals: 6, kind: "token" },
  { symbol: "TripleT", mint: "J8PSdNP3QewKq2Z1JJJFDMaqF7KcaiJhR7gbr5KZpump", decimals: 6, kind: "token" },
  { symbol: "ETCHY", mint: "GM8EysYT8NRSsoULdeYShbRsUdhoUoiB9EN4eW3YETCH", decimals: 6, kind: "token" },
  { symbol: "TWO", mint: "7jHGjfwer6d7eMjvPuHJdxpRxsQk7TDZ7BxVyHEFpump", decimals: 6, kind: "token" },
  { symbol: "BITPE", mint: "4y9vKsAbgB4nZNQ8s2QxWm5BVN4hPexvhAFK56UPpump", decimals: 6, kind: "token" },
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
