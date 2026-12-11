/** One hourly close from the deepest pool, priced in USD per token. */
export interface Close {
  /** Unix seconds. */
  ts: number;
  c: number;
}

/** Everything the model reads for one mint at one moment. Nothing else goes in. */
export interface EngineInputs {
  mint: string;
  symbol: string;
  decimals: number;
  /** Unix seconds. Closes after this are ignored, so the replay can pass a full history. */
  asOf: number;
  /** Pool the closes come from (rank 1). Recorded so anyone can pull the same candles. */
  pricePool: string;
  /** Hourly closes, oldest first. GeckoTerminal skips hours with no trades, so gaps are fine. */
  closes: Close[];
  /** Ranked pools and their USD reserves at asOf. Depth is their sum. */
  pools: { address: string; reserveUsd: number }[];
  token: {
    mintAuthority: string | null;
    freezeAuthority: string | null;
    /** Share of supply held by the top 10 holders, 0–100. Null when unknown. */
    top10Pct: number | null;
    holdersCount: number | null;
  };
}

/** What gets published onchain, in the units the registry stores. */
export interface RiskParams {
  listable: boolean;
  /** Max loan-to-value, basis points. 0 when not listable. */
  ltvBps: number;
  /** Liquidation threshold, basis points. */
  liqThresholdBps: number;
  /** Liquidation bonus paid to the liquidator, basis points. */
  liqBonusBps: number;
  /** Supply cap in the token's base units (u64 as a decimal string). 0 when not listable. */
  supplyCap: string;
}

/** The numbers behind the parameters, for the app and the audit trail. */
export interface Metrics {
  priceUsd: number;
  candles: number;
  historyDays: number;
  /** Stdev of hourly log returns over the sigma window. */
  sigmaHourly: number;
  /** sigmaHourly · √24. */
  sigmaDaily: number;
  /** 99th-percentile worst fall over the liquidation horizon, as a fraction. */
  drop99Liq: number;
  /** 99th-percentile worst fall over the bonus horizon (time a liquidator holds the tokens). */
  drop99Bonus: number;
  depthUsd: number;
  /** Multiplier from holder concentration, 1 = no haircut. */
  concentration: number;
  supplyCapUsd: number;
}

export interface EngineResult {
  modelVersion: string;
  params: RiskParams;
  metrics: Metrics;
  /** Why a token is not listable, or what limited it. Plain sentences for the app. */
  reasons: string[];
}
