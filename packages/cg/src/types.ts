/** A candle as CoinGecko returns it: [unix seconds, open, high, low, close, volume USD]. */
export type Candle = { ts: number; o: number; h: number; l: number; c: number; v: number };

export type Timeframe = "day" | "hour" | "minute";

export interface Pool {
  address: string;
  name: string;
  dex: string;
  baseMint: string;
  quoteMint: string;
  reserveUsd: number;
  createdAt: string | null;
  priceUsdBase: number | null;
  volume24hUsd: number | null;
}

export interface TokenInfo {
  mint: string;
  symbol: string;
  name: string;
  /** Null when revoked; otherwise "yes" or the authority's address. */
  mintAuthority: string | null;
  freezeAuthority: string | null;
  gtScore: number | null;
  holdersCount: number | null;
  /** Share of supply held by the top 10 holders, 0–100, when CoinGecko reports it. */
  top10Pct: number | null;
}

export interface Holder {
  address: string;
  pct: number;
}
