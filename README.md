# Vanna Risk Desk

Turns a Solana token into the lending parameters a market needs (max LTV, liquidation
threshold, liquidation bonus, supply cap), proves them with a bad-debt replay, and
publishes them onchain for Vanna to read.

## Layout

| Path | What it does |
| --- | --- |
| `packages/cg` | Typed CoinGecko onchain client: pools, OHLCV with paging, token info, holders, prices. Rate-limited, retries 429/5xx. |
| `packages/engine` | Risk model: market data → LTV, liquidation threshold, bonus, supply cap. Replay: the flat 75% rule vs Risk Desk over a year of history. Both pure. |
| `programs/risk_registry` | Anchor program: one `RiskParams` account per mint, written by the publisher key, read by lenders. |
| `packages/registry` | TypeScript client for the program: addresses, instructions, account decoding. |
| `apps/web` | Next.js app. My Bag: what a wallet can borrow, its liquidation price, paper loans. Pro: parameters checked against the registry, and the replay charts. |
| `apps/worker` | Ingest jobs that keep Postgres current, and the hourly params job that writes snapshots. |
| `db/migrations` | Postgres schema: assets, pools, reserve history, candles, token info, snapshots. |

Coming next: Vanna reading the registry by CPI (`demo_lender`).

## Run it in Docker

Everything runs locally in containers: Postgres, a Solana test validator with `risk_registry`,
a one-shot setup (schema, registry init, demo wallet), the worker and the web app. Nothing talks
to a hosted chain.

```bash
anchor build                    # once: the image needs target/deploy/risk_registry.so
cp .env.example .env            # set CG_KEY; compose overrides the database and RPC hosts
docker compose up -d --build    # http://localhost:3001, Postgres on 5433, RPC on 8899
docker compose logs -f worker   # first backfill of every token takes a while
```

The validator starts from a fresh ledger on every `up`, and setup re-initializes the registry and
re-funds the demo wallet; the worker publishes after its first params run. On Windows, run these
from WSL (the image build needs the `.so` built there).

## Run it without Docker

```bash
cp .env.example .env        # fill in CG_KEY and DATABASE_URL
npm install
npm run db:migrate          # safe to run again
npm run backfill            # a year of hourly + daily candles for the starting tokens (~30s)
npm run params              # run the model now and print each token's parameters
npm run replay              # replay the flat 75% rule and Risk Desk over the stored year
npm run worker              # backfill, then hourly reserves/candles/params and daily pools/info/replay
npm test
```

`CG_KEY` stays in the server's `.env`. It is never sent to the app or committed.

## What the worker stores

| Job | Endpoint | Refresh |
| --- | --- | --- |
| discover | `/onchain/networks/solana/tokens/{mint}/pools` | on start, daily |
| reserves | `/onchain/networks/solana/pools/multi/{pools}` | hourly (also writes `pool_reserves`) |
| candles | `/onchain/networks/solana/pools/{pool}/ohlcv/{hour,day}` | hourly append; backfill pages back 365 days |
| info | `/onchain/networks/solana/tokens/{mint}/info`, `/top_holders` | daily |

The top 3 pools per mint are kept, and depth sums them. A pool counts only with reserves ≥ $10K,
24h volume ≥ 2% of reserves, and at least 7 days of age, so new or barely traded pools reporting
inflated reserves (SOL had several, up to $1.8B each) don't set depth or the supply cap. Volatility comes
from whichever kept pool has the most hourly history. When none of the three has a year of
history (SOL's deepest pools are often days old), the deepest older pool is kept as well, at rank 4,
for prices only: one with a year if there is one, else one with 90 days. Candles are priced in the token itself (`token={mint}`),
so it doesn't matter which side of the pool the token is on.

Tokens are in `apps/worker/src/assets.ts`, in four groups: Vanna's Solana collateral (SOL, LSTs,
xStocks, its stablecoins), tokenized real-world assets (more xStocks, gold, yield-bearing dollars),
established long-tail tokens, and tokens trending on Solana when the list was made, most of them
days or weeks old so the model refuses them. Adding a token is one line there.

## The risk model

`packages/engine/src/model.ts`, version `rd-0.1.0`. From the last 90 days of hourly closes (older ones are ignored), pool depth and holder data:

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

## The replay

`packages/engine/src/replay.ts`. Walks each token's stored history hour by hour under two
policies and counts the bad debt each would have left:

- **Flat 75%**: 75% max LTV, 80% threshold, no supply cap, as a lender without a risk model might set it.
- **Risk Desk**: the model rerun every hour on the 90 days before that hour only, so it never sees the
  future. Open loans follow the current threshold, as they would reading the registry.

Both face the same borrowers (`DEFAULT_MARKET`): each hour, collateral worth 0.2% of pool depth
arrives and borrows the maximum. Nobody tops up, and loans are repaid after 7 days unless liquidated.
A loan is liquidated when the hour's low reaches its threshold. One hour later its collateral is
sold at the lower of the liquidation price and that hour's close. Everything liquidated in the
same hour is sold together into the pools (constant-product, half the depth on the token side).
Whatever the sale doesn't cover is bad debt. The first 30 days are warm-up.

Pool depth comes from `pool_reserves` where stored, otherwise today's depth scaled by
√(price then / price now). Token info (authorities, holders) has no history, so today's is used
throughout. Each run is stored in `replay_runs` with hourly series for the chart and an `inputs_hash`.

### Results, Dec 14 2026

All 45 tokens, about a year of hourly data each (less for younger tokens). The flat rule lost money
on every one: $14.6M of bad debt on $1.51B lent. Risk Desk lost $0 on all 45. The twelve biggest
losses under the flat rule:

| Token | Lent, flat 75% | Bad debt | Rate | Lent, Risk Desk | Bad debt | Liquidations, flat → Risk Desk |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| SOL | $567.2M | $5.55M | 0.98% | $73.1M | $0 | 3,877 → 680 |
| TRUMP | $88.2M | $1.97M | 2.23% | $7.56M | $0 | 5,563 → 763 |
| WIF | $51.3M | $680K | 1.32% | $6.50M | $0 | 5,281 → 697 |
| Fartcoin | $81.7M | $542K | 0.66% | $13.4M | $0 | 5,740 → 758 |
| QQQx | $18.5M | $534K | 2.89% | $1.36M | $0 | 1,224 → 335 |
| CRCLx | $50.9M | $491K | 0.96% | not listed | $0 | 4,757 → 0 |
| POPCAT | $40.6M | $487K | 1.20% | $5.26M | $0 | 5,319 → 694 |
| PNUT | $28.8M | $443K | 1.54% | $2.57M | $0 | 5,116 → 534 |
| TSLAx | $23.9M | $432K | 1.81% | not listed | $0 | 2,659 → 0 |
| RAY | $101.7M | $372K | 0.37% | $8.54M | $0 | 4,362 → 523 |
| JitoSOL | $34.4M | $357K | 1.04% | not listed | $0 | 3,773 → 0 |
| BOME | $70.8M | $300K | 0.42% | $7.39M | $0 | 2,761 → 305 |

"Not listed" tokens are refused by the model (mint authority set, or concentrated holders), so Risk
Desk lends nothing against them. JitoSOL, TSLAx and CRCLx are issuer-backed; whether to exempt
known issuers is an open decision (`docs/HANDOVER.md`). The notes below were written for the
Dec 11 run on five tokens and have not been re-run since.

What this does and doesn't show:

- **In this history, bad debt came from crowded exits, not price gaps.** With demand 100× smaller,
  neither policy loses anything. The flat rule loses money because it lets more collateral in than
  the pools can absorb when it all gets liquidated together.
- **So the supply cap does most of the work.** With its cap removed, Risk Desk still loses money on
  SOL (2.10%), WIF (0.85%) and POPCAT (0.91%). On SOL that's more than the flat rule's 0.39%, because
  its higher threshold (83% vs 80%) leaves less room for slippage. No gap in this year was big enough
  to test LTV and threshold on their own.
- **Risk Desk liquidates fewer borrowers.** Given exactly the same loans (tiny demand, so the cap never
  binds), it liquidates a third to two-thirds as many as the flat rule (WIF 2,518 vs 5,309; SOL 1,426 vs 2,130).
- **The cap is conservative.** It is full in about 90% of hours. The cap assumes half of all supply
  is liquidated at once (`stressLiquidatedShare`). Lower that and Risk Desk lends more:

| `stressLiquidatedShare` | Lent, as a share of the flat rule | Bad debt rate |
| --- | --- | --- |
| 0.5 (default) | 10–13% | 0% |
| 0.25 | 20–25% | 0%, SOL 0.01% |
| 0.1 | 46–58% | up to 0.92% (SOL) |
| 0.05 | 67–100% | up to 1.93% (SOL) |

"Lent" depends on the demand assumption (0.2% of depth an hour), so compare the policies with each
other, not with a real market.

## The registry onchain

`programs/risk_registry` (Anchor 1.2.2). Program id `4csoRiAHbF6o6wWPgCjyk5zrzqqbfNNPoyfc93poTvfi` is the dev key;
run `anchor keys sync` to use your own.

| Account | Seeds | Holds |
| --- | --- | --- |
| `Config` | `["config"]` | admin, publisher |
| `RiskParams` | `["params", mint]` | listable, `ltv_bps`, `liq_threshold_bps`, `liq_bonus_bps`, `supply_cap` (base units), `inputs_hash`, `model_version`, `as_of`, `updated_at`, `sequence` |

| Instruction | Who | What |
| --- | --- | --- |
| `initialize(publisher)` | program upgrade authority only | creates `Config`, so nobody can claim the registry between deploy and setup |
| `set_publisher`, `set_admin` | admin | rotate keys (a multisig later) |
| `upsert_params(input)` | publisher | writes a mint's set. Refuses: LTV not below threshold, threshold over 95%, bonus over 30%, a threshold where collateral can't pay the bonus, not-listable with LTV or cap above 0, `as_of` not newer than stored or in the future |
| `check_loan(collateral, debt, max_age)` | anyone, by CPI | fails if not listable, stale, or over max LTV |
| `check_deposit(total_after, max_age)` | anyone, by CPI | fails if not listable, stale, or over the supply cap |
| `check_liquidatable(collateral, debt, max_age)` | anyone, by CPI | fails unless debt has reached the threshold. Works for delisted mints, so open positions can still be closed |

The worker's `publish` step runs hourly after `params`. It sends a mint's latest snapshot when the
numbers differ from onchain or the onchain set is over 6 hours old (so lenders' freshness checks keep
passing), and records each transaction in `publications`. `inputs_hash` onchain is the snapshot's,
so any published number can be traced to the exact candles behind it.

### Run it locally

```bash
anchor build
scripts/localnet.sh                         # local validator + program + stand-in mints, port 8899
npm run test:chain                          # 9 tests against the deployed program (fresh ledger)
solana-keygen new -o ~/.config/solana/riskdesk-publisher.json
solana -u localhost airdrop 10 $(solana-keygen pubkey ~/.config/solana/riskdesk-publisher.json)
# .env: RPC_URL=http://127.0.0.1:8899  PUBLISHER_KEYPAIR=~/.config/solana/riskdesk-publisher.json
npm run registry:init -w @riskdesk/worker   # your CLI wallet (upgrade authority) becomes admin
npm run params && npm run publish:params
```

On Surfpool instead: `surfpool start`, then `anchor deploy` and the last three steps. Surfpool forks
mainnet, so the real mints are there and `localnet.sh`'s stand-ins aren't needed.

## The app

Docs: `docs/EXPLAINER.md` (what this is, the full flow, how it helps Vanna), `docs/UI.md` (screens
and how Vanna can adopt the UI), `docs/CONTRACTS.md` (the registry and what Vanna's program would
add), `docs/HANDOVER.md` (setup and status).

```bash
npm run dev -w @riskdesk/web                # http://localhost:3000
```

It reads Postgres (`DATABASE_URL`) and the registry (`RPC_URL`, default `http://127.0.0.1:8899`)
from the root `.env`, so run the worker and the localnet steps above first. Nothing from CoinGecko
reaches the browser: the pages are rendered on the server from stored data.

- **My Bag** reads a wallet's balances of the listed tokens (or amounts typed in), shows what each
  can borrow, and plans a loan: liquidation price, status after a chosen fall, how often a fall that
  size happened within a day, and what a flat 75% lender would have done. Paper loans are kept in the
  browser and marked to the latest price.
- **Pro** lists every token's parameters next to what the registry holds (same numbers and inputs
  hash, or not), and charts the replay for each token: price, max LTV, open loans and bad debt for
  both lenders on one time axis, with a table view.

For a demo wallet on the local validator, `npx tsx scripts/demo-wallet.mts` mints balances of the
stand-in tokens (their mint authority is your CLI wallet there) and prints an address to set as
`DEMO_WALLET` in `.env`, which the "Use demo wallet" link fills in.

The app builds with webpack (`next dev --webpack`): workspace packages import `./x.js` for `x.ts`,
which webpack maps with `extensionAlias` and Turbopack does not yet.
