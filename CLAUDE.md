# Vanna Risk Desk: notes for Claude

Hackathon project: turn Solana tokens into lending parameters (max LTV, liquidation threshold,
bonus, supply cap), prove them with a bad-debt replay, publish them onchain for Vanna, and show
them in a web app. README.md has the full model, replay results and commands; read it first.

## Where things stand (Dec 11)

Branches are stacked and not merged yet. Each builds on the one before:
`feat/risk-engine` → `feat/replay-backtest` → `feat/risk-registry` → `feat/web-app` (latest, use this).

Done: data layer (CoinGecko → Postgres), risk engine (model rd-0.1.0), replay vs a flat 75% rule
(Risk Desk had 0 bad debt on all five tokens over a year), Anchor registry program with 9 onchain
tests, publisher job, web app (My Bag and Pro pages).

Plan left: Dec 14 polish and a 3-minute video; Dec 15 submit and an X thread. Cut first if behind:
share card/Blink, and `demo_lender` (a lender program that reads the registry by CPI).

## Update (Dec 14)

- Everything runs in Docker (`docker compose up -d --build`, see README "Run it in Docker"):
  Postgres on 5433, validator on 8899, web on 3001. Local only: never deploy or write to
  test.vanna.finance or Vanna's hosted fork (`rpc-devnet.solana.vanna.finance`); reading it is fine.
- 55 tokens in `apps/worker/src/assets.ts`: Vanna's fork collateral (SOL, JitoSOL, JupSOL, xStocks,
  stables), RWAs (more xStocks, XAUt0, USDY, syrupUSDC), long tail, and trending tokens.
- Pool filter: a pool counts only with 24h volume ≥ 2% of reserves and ≥ 7 days of age. SOL had
  fake MONERO/SOL pools reporting $1.8B; its depth is now $28M and cap $992K.
- README results refreshed Dec 14 (45 tokens: flat 75% $14.6M bad debt, Risk Desk $0; SOL $5.55M vs $0).
  `tweet-assets/` still uses the old SOL numbers.
- Next: add "Risk Desk recommends" columns to Vanna's analytics Collateral view
  (`Vanna_Finance_Backend`, `apps/solana/components/analytics/views/collateral.tsx`), fed by this
  app's `/api/params`, run locally. Vanna core program on the fork: `H37YVBG3eGtz89ofd7iDLc2PJgn12778392XeU2QJcGC`
  (asset configs hold liquidation bonus and max per account; it has no CPI hook to the registry yet).
- Docker gotchas: the validator needs `seccomp:unconfined` (io_uring) and binds to the container's
  own IP (0.0.0.0 is refused). The image copies the prebuilt `target/deploy/risk_registry.so`.

## Update (Dec 14, later)

- Hosted: Rohit's port inside Vanna's app at `test.longtail.vanna.finance/risk-analytics`
  (branch `vanna-long-tail`). This repo's UI is offered to it as `docs/vanna/*.patch` (see `docs/UI.md`);
  do not push UI changes into Vanna's repo, the team adopts them.
- Handover doc for Rohit: `docs/HANDOVER.md` (what was built, how it helps Vanna, the Vanna
  integration, contracts, setup). Read it after the README.
- Vanna integration lives in `vannafinance/Vanna_Finance_Backend` on `feat/risk-desk-collateral`:
  a separate "Risk Desk recommendations" table on the Collateral view, read-only, enabled by
  `RISK_DESK_URL`. Vanna's core program is unchanged.
- Web app now has Vanna branding, full metadata, a live share card and the chameleon mascot.
- Disk: every image rebuild grows Docker's disk; at 1 GB free on C: Docker would not start.
  Keep 20 GB free and run `docker builder prune -f` after rebuilds.

## Layout

- `packages/cg`: CoinGecko onchain API client. `packages/engine`: model + replay, pure.
- `packages/registry`: TS client for the program (reads `src/idl.json`).
- `programs/risk_registry`: Anchor 1.2.2 program. Declared id `4csoRiAHbF6o6wWPgCjyk5zrzqqbfNNPoyfc93poTvfi`.
- `apps/worker`: ingest, params, replay and publish jobs (`src/cli.ts`). `db/migrations`: schema.
- `apps/web`: Next.js 16 app. `scripts/`: localnet.sh, mint-accounts.mts, demo-wallet.mts.

## Running it locally

On Windows, do all of this inside WSL (Ubuntu): `localnet.sh` is bash and the Solana test
validator does not run on plain Windows. Clone inside the WSL home (`~/vanna-risk-desk`), not
under `/mnt/c`. localhost:3000 opens in the Windows browser.

Needs Node 22+, Docker (Postgres), Rust + Solana CLI + Anchor 1.2.2 (`avm install 1.2.2 && avm use 1.2.2`).

```bash
git checkout feat/web-app && npm install
docker run -d --name riskdesk-pg -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=riskdesk -p 5432:5432 postgres:16
cp .env.example .env            # set CG_KEY; the rest of the defaults work
npm run db:migrate && npm run backfill && npm run params && npm run replay
anchor build                    # "Program ID mismatch" warning is fine; else add --ignore-keys
scripts/localnet.sh             # separate terminal, keep it running (resets the chain each start)
npm run registry:init -w @riskdesk/worker
npm run publish:params
npx tsx scripts/demo-wallet.mts # put the printed DEMO_WALLET=... line in .env
npm run dev -w @riskdesk/web    # http://localhost:3000
```

After the first time: `docker start riskdesk-pg`, `scripts/localnet.sh`, the three step-8 commands
(registry:init, publish:params, demo-wallet), then `npm run dev -w @riskdesk/web`.

## Gotchas

- The web app must run with webpack (`--webpack`, already in its scripts). Workspace packages
  import `./x.js` for `x.ts`; webpack maps that with `extensionAlias`, Turbopack does not.
- `localnet.sh` loads the program at the declared id, so the gitignored program keypair is not needed.
- Publishing needs SOL in the publisher wallet. With `.env.example` defaults the publisher is the
  CLI wallet, which the test validator funds. Otherwise `solana -u localhost airdrop 10 <publisher>`.
- The program rejects LTV equal to the threshold; the engine keeps LTV at threshold − 1 bp.
- Stand-in mints on localnet have your CLI wallet as mint authority (that is how demo-wallet mints).
  Surfpool would fork mainnet instead; it is untested so far.

## Rules

- Never commit `.env`, keypairs, `target/`, `test-ledger/`, `.next/`. `CG_KEY` stays server-side,
  never in the browser or git.
- Branch names describe the work (`feat/...`); no tool names in them.
- UI: Vanna brand (Plus Jakarta Sans, violet #703AE6, brand gradient only on the one primary
  action, table headers #111827). No filler copy, no emoji, no decorative gradients. Real data
  only. Charts: one axis per chart, small multiples, Risk Desk #703AE6 vs flat 75% #FC5457, status
  shown with a shape and a word, never color alone.
- Run `npm test` and `npx tsc -b` before committing; `npx tsc --noEmit -p apps/web` for the app.
