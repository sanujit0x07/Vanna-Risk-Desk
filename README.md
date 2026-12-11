# Vanna Risk Desk

Turns a Solana token into the lending parameters a market needs (max LTV, liquidation
threshold, liquidation bonus, supply cap), proves them with a bad-debt replay, and
publishes them onchain for Vanna to read.

## Layout

| Path | What it does |
| --- | --- |
| `packages/cg` | Typed CoinGecko onchain client: pools, OHLCV with paging, token info, holders, prices. Rate-limited, retries 429/5xx. |
| `packages/engine` | Risk model: market data → LTV, liquidation threshold, bonus, supply cap. Pure, so the replay can rerun it at any past hour. |
| `apps/worker` | Ingest jobs that keep Postgres current, and the hourly params job that writes snapshots. |
| `db/migrations` | Postgres schema: assets, pools, reserve history, candles, token info, snapshots. |

Coming next: replay backtest, `programs/risk_registry` (Anchor), `apps/web`.

## Run it

```bash
cp .env.example .env        # fill in CG_KEY and DATABASE_URL
npm install
npm run db:migrate          # safe to run again
npm run backfill            # 90 days of hourly + daily candles for the starting tokens
npm run params              # run the model now and print each token's parameters
npm run worker              # backfill, then hourly reserves/candles/params and daily pools/info
npm test
```

`CG_KEY` stays in the server's `.env`. It is never sent to the app or committed.

## What the worker stores

| Job | Endpoint | Refresh |
| --- | --- | --- |
| discover | `/onchain/networks/solana/tokens/{mint}/pools` | on start, daily |
| reserves | `/onchain/networks/solana/pools/multi/{pools}` | hourly (also writes `pool_reserves`) |
| candles | `/onchain/networks/solana/pools/{pool}/ohlcv/{hour,day}` | hourly append; first run pages back 90 days |
| info | `/onchain/networks/solana/tokens/{mint}/info`, `/top_holders` | daily |

The top 3 pools per mint (reserve ≥ $10K) are kept, and depth sums them. Volatility comes
from whichever kept pool has the most hourly history. When all three are newer than 90 days
(SOL's deepest pools often are), the deepest older pool is kept as well, at rank 4, for prices only. Candles are priced in the token itself (`token={mint}`),
so it doesn't matter which side of the pool the token is on.

Starting tokens (from Vanna's Solana collateral list) are in `apps/worker/src/assets.ts`.

## The risk model

`packages/engine/src/model.ts`, version `rd-0.1.0`. From 90 days of hourly closes, pool depth and holder data:

| Output | Rule |
| --- | --- |
| Liquidation bonus | 1% costs + 1.5 × the 1-in-100 one-hour fall, kept between 4% and 15% |
| Liquidation threshold | A position liquidated here stays solvent after a 1-in-100 one-day fall and the bonus: `(1 − D₉₉) / (1 + bonus)` |
| Max LTV | A new loan at max LTV takes that same fall before it can be liquidated: `threshold × (1 − D₉₉)` |
| Supply cap | If half of all supply is liquidated at once, selling it into the pools costs no more than the bonus leaves after fees (constant-product approximation) |

D₉₉ is the larger of the observed 99th-percentile path drawdown (the lowest point inside the
window, not the close at its end) and what a normal model with 30-day sigma gives. Top-10 holders
above 25% cut threshold, LTV and cap (down to ×0.75). A token isn't listable with a live mint or
freeze authority, under 30 days of history, under $250K depth, or a max LTV under 10%. In that
case LTV and cap are 0, and threshold and bonus stay so existing positions can still be closed.

Each run writes a row to `snapshots`: the parameters, the reasons, and the inputs (pools, token
info, config, and the candle range with its own hash). `inputs_hash` is the SHA-256 of those
inputs, so anyone can pull the same candles, rerun the model and check a number.
