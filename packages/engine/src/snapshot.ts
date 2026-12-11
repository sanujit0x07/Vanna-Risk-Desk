import { sha256 } from "./hash.js";
import type { EngineInputs } from "./types.js";
import type { ModelConfig } from "./model.js";
import { DEFAULT_CONFIG, MODEL_VERSION } from "./model.js";

/**
 * What a snapshot stores as `inputs`: everything but the closes themselves, which
 * stay in `candles` and are pinned by pool, range, count and their own hash.
 * Anyone can pull the same candles, rerun the model and get the same `inputs_hash`.
 */
export function snapshotInputs(input: EngineInputs, config: Partial<ModelConfig> = {}) {
  const closes = input.closes.filter((c) => c.ts <= input.asOf && c.c > 0);
  return {
    modelVersion: MODEL_VERSION,
    config: { ...DEFAULT_CONFIG, ...config },
    mint: input.mint,
    symbol: input.symbol,
    decimals: input.decimals,
    asOf: input.asOf,
    pools: input.pools,
    token: input.token,
    closes: {
      pool: input.pricePool,
      timeframe: "hour",
      from: closes[0]?.ts ?? null,
      to: closes.at(-1)?.ts ?? null,
      n: closes.length,
      sha256: sha256(closes.map((c) => [c.ts, c.c])),
    },
  };
}

export const inputsHash = (input: EngineInputs, config: Partial<ModelConfig> = {}) =>
  sha256(snapshotInputs(input, config));
