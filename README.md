# Vanna Risk Desk

Turns a Solana token into the lending parameters a market needs (max LTV, liquidation
threshold, liquidation bonus, supply cap), proves them with a bad-debt replay, and
publishes them onchain for Vanna to read.

## Layout

| Path | What it does |
| --- | --- |
| `packages/cg` | Typed CoinGecko onchain client: pools, OHLCV with paging, token info, holders, prices. Rate-limited, retries 429/5xx. |
| `apps/worker` | Ingest jobs that keep Postgres current. |
| `db/migrations` | Postgres schema: assets, pools, reserve history, candles, token info, snapshots. |

Coming next: `packages/engine` (risk model + replay), `programs/risk_registry` (Anchor), `apps/web`.

## Run it

```bash
cp .env.example .env        # fill in CG_KEY and DATABASE_URL
npm install
npm run db:migrate          # safe to run again
npm run backfill            # 90 days of hourly + daily candles for the starting tokens
npm run worker              # backfill, then hourly reserves/candles and daily pools/info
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

The top 3 pools per mint (reserve ≥ $10K) are kept. Volatility comes from the deepest
pool, and depth sums all three. Candles are priced in the token itself (`token={mint}`),
so it doesn't matter which side of the pool the token is on.

Starting tokens (from Vanna's Solana collateral list) are in `apps/worker/src/assets.ts`.
