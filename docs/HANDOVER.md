# Risk Desk: what we built, how it helps Vanna, and how to run it

Written Dec 14 2026 for Rohit, who is taking over. Also read `docs/EXPLAINER.md` (the full flow and
why it matters), `docs/UI.md` (screens and adoption) and `docs/CONTRACTS.md` (onchain work). README.md has the model and replay details;
this page is the overview: what exists, what was changed where, and what you need installed.

## 1. What Risk Desk is

Vanna sets each collateral's lending parameters by hand today (max per account, liquidation
bonus). Risk Desk computes them from market data instead and proves they would have held up:

1. **Data.** A worker pulls a year of pool, price, liquidity and holder data for 55 Solana tokens
   from CoinGecko's onchain API into Postgres, and keeps it current (hourly and daily jobs).
2. **Model (`rd-0.1.0`).** For each token it computes max LTV, liquidation threshold,
   liquidation bonus and supply cap from volatility, real pool depth (inflated pools are
   ignored) and holder concentration. It refuses tokens it cannot price safely and says why.
3. **Replay.** It replays a year of prices against two lenders: a flat 75% LTV rule and Risk
   Desk's parameters. Across all 45 replayed tokens (run Dec 14 2026), the flat rule loses
   $14.6M to bad debt on $1.51B lent and loses money on every token; Risk Desk loses $0.
   (SOL alone: flat 75% $5.55M, Risk Desk $0.)
4. **Registry onchain.** The parameters are published to a Solana program, `risk_registry`, so a
   lender can read them, or check a loan against them, inside its own transaction.
5. **Web app** (screens and features: `docs/UI.md`). My Bag: paste a wallet, see what each token could borrow, its liquidation price
   and how often a fall that size has happened. Pro: every token's parameters, the reasons
   behind them, whether the onchain copy matches, and the replay charts.

## 1b. Where it runs

| Version | Where | Source |
| --- | --- | --- |
| Standalone (this repo) | Local only, Docker, `http://localhost:3001` | `sanujit0x07/Vanna-Risk-Desk`, branch `feat/web-app` |
| Inside Vanna's app | `https://test.longtail.vanna.finance/risk-analytics/` (behind Vanna's access code) | `vannafinance/Vanna_Finance_Backend`, branch `vanna-long-tail`, Rohit's commit `a4d4067` |

The hosted version is Rohit's port: the engine copied into `apps/solana/lib/riskdesk/`, run in
memory (no Postgres, no `risk_registry`), compared against Long Tail's onchain asset weights. The
new UI from this repo has not been brought into it; `docs/UI.md` explains how, with a ready patch
in `docs/vanna/`.

## 2. How it helps Vanna

- **Listing new collateral with evidence.** Each token gets parameters plus a replay showing
  what they would have cost over a year, instead of a judgement call.
- **Safer numbers for existing collateral.** Vanna's Collateral analytics view can show Risk
  Desk's recommendation next to each asset's live onchain settings (see section 3).
- **A path to enforcement.** `risk_registry` has `check_loan`, `check_deposit` and
  `check_liquidatable` instructions. Vanna's program could call them by CPI so a loan above the
  recommended LTV or a deposit over the supply cap fails onchain. That is not wired up yet.
- **A user-facing tool.** My Bag explains borrowing power and liquidation risk in plain terms,
  with Vanna's branding and mascot, and can be linked from Vanna's site.

## 3. What was integrated into Vanna's app

Repository `vannafinance/Vanna_Finance_Backend`, branch **`feat/risk-desk-collateral`** (from
`main`, pushed, not merged). Two commits: `ac00bb8` and `104dbab`, also saved as
`docs/vanna/collateral-panel.patch`. Only the Solana web app changed:

| File | Change |
| --- | --- |
| `apps/solana/app/api/solana/analytics/risk-desk/route.ts` | New. Server route that reads Risk Desk's `/api/params` from `RISK_DESK_URL` and returns each token's recommended parameters. Returns `not-configured` when the variable is unset, so production is unaffected. |
| `apps/solana/hooks/use-analytics.ts` | New `useRiskDeskParams` hook for that route. |
| `apps/solana/lib/analytics/server/store.ts` | Adds `mint` to `AssetInfo`, so assets can be matched to Risk Desk by mint. |
| `apps/solana/lib/analytics/definitions.ts` | Tooltip text for "Risk Desk". |
| `apps/solana/components/analytics/views/collateral.tsx` | A separate "Risk Desk recommendations" table under Asset settings: status, max LTV, liquidation threshold, recommended bonus beside the onchain bonus, supply cap. The asset table itself is unchanged. Hidden when Risk Desk is not configured. |

To see it locally, add `RISK_DESK_URL=http://localhost:3001` to `apps/solana/.env.local`, start
Risk Desk (section 5), then `npx next dev -p 3005` in `apps/solana` and open
`/analytics/collateral`. Dev mode uses about 6 GB of RAM.

It is read-only: nothing is written to Vanna's fork, to test.vanna.finance, or to Vanna's program.

## 4. Contracts: what changed

| Program | Address | Status |
| --- | --- | --- |
| `risk_registry` (new, this repo) | `4csoRiAHbF6o6wWPgCjyk5zrzqqbfNNPoyfc93poTvfi` | New Anchor 1.2.2 program. Runs on the local validator only; not deployed to any public cluster. 9 onchain tests. |
| Vanna core program | `H37YVBG3eGtz89ofd7iDLc2PJgn12778392XeU2QJcGC` | **Unchanged.** No code or config of Vanna's program was modified. |

`risk_registry` holds one `RiskParams` account per mint (seeds `["params", mint]`):
listable, LTV, threshold and bonus in basis points, supply cap in base units, the hash of the
inputs, model version, `as_of`, and a sequence number.

| Instruction | Who | What |
| --- | --- | --- |
| `initialize(publisher)` | program upgrade authority | Creates the config with admin and publisher. |
| `set_publisher`, `set_admin` | admin | Hand a role to another key (a multisig later). |
| `upsert_params(input)` | publisher | Writes a mint's parameters. Rejects unsafe sets (threshold over 95%, bonus over 30%, a bonus the collateral cannot pay, LTV not below threshold) and sets older than the stored one. |
| `check_loan`, `check_deposit`, `check_liquidatable` | anyone, by CPI | Fail when a loan is over max LTV, a deposit is over the cap, a position is not yet liquidatable, or the parameters are older than `max_age_secs`. |

Step-by-step options (set by hand, enforce in the program, run the registry) are in
`docs/CONTRACTS.md`. In short, to make Vanna enforce these, Vanna's program would need a change: pass the mint's `RiskParams`
account into borrow, deposit and liquidate, and CPI into the `check_*` instruction (or read the
account directly). That needs Vanna's program authority and a decision from the team.

## 5. What you need to set it up

### Accounts and keys

- **CoinGecko API key** (Pro or Analyst plan) as `CG_KEY` in `.env`. Server only; never in git
  or the browser. Without it the worker cannot fetch data.
- Nothing else: no hosted database, RPC or wallet is required. Everything runs locally.

### Software

| Tool | Version | Why |
| --- | --- | --- |
| Docker Desktop (with WSL 2 on Windows) | recent | Runs Postgres, the Solana validator, worker and web app. |
| WSL Ubuntu (Windows only) | 22.04+ | The validator and `anchor build` do not run on plain Windows. Clone into `~/vanna-risk-desk`, not `/mnt/c`. |
| Rust + Solana CLI + Anchor | Anchor 1.2.2 (`avm install 1.2.2 && avm use 1.2.2`) | Builds `target/deploy/risk_registry.so`, which the Docker image copies. |
| Node | 22+ | Only for running outside Docker, tests and type checks. |
| Disk | 20 GB free on C: | Docker's disk grows with every rebuild; when C: fills, Docker stops starting. |

### The stack (`docker compose up -d --build`)

| Service | Port | What |
| --- | --- | --- |
| `postgres` | 5433 | Postgres 16. Schema from `db/migrations/001`–`003`. Data kept in the `pgdata` volume. |
| `validator` | 8899 | `solana-test-validator` with `risk_registry` loaded. Fresh ledger each start. Needs `seccomp:unconfined`. |
| `setup` | none | One shot: migrations, registry init, demo wallet with stand-in tokens. |
| `worker` | none | Backfill, replay, then hourly params and publishing to the registry. |
| `web` | 3001 | The Next.js app (built with webpack). |

```bash
anchor build                    # once, in WSL
cp .env.example .env            # set CG_KEY
docker compose up -d --build    # then open http://localhost:3001
docker compose logs -f worker   # first backfill takes a while
```

After a rebuild, run `docker builder prune -f` now and then to keep the disk in check.

## 6. Open decisions

1. **Issuer-backed tokens.** 18 of 45 tokens are refused, mostly because their mint authority is
   set (JitoSOL, JupSOL, xStocks, XAUt0, syrupUSDC). That rule is right for memecoins but blocks
   Vanna's own collateral. Proposal: exempt known issuers.
2. **Enforcement.** Whether Vanna's program should CPI into `risk_registry` (section 4).
3. **Hosting.** Everything is local by design. Hosting Risk Desk needs a server, a database and
   a decision on which cluster the registry lives on.
