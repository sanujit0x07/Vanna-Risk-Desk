# Risk Desk explained

What it is, how it works end to end, and why it matters for Vanna. For setup see
`docs/HANDOVER.md`; for the screens see `docs/UI.md`; for the onchain side see `docs/CONTRACTS.md`.

## The problem

A lender has to decide, for every token it accepts as collateral:

- **Max LTV:** how much can be borrowed against it.
- **Liquidation threshold:** at what loan-to-value the position is closed.
- **Liquidation bonus:** how much a liquidator is paid to close it.
- **Supply cap:** how much of the token the lender accepts in total.

Set them too loose and a crash leaves loans the collateral can't cover: **bad debt**, which the
lenders' depositors absorb. Set them too tight and nobody borrows. Most lenders pick these numbers
by hand, or use one rule for everything (75% LTV is common). Long-tail tokens make that worse:
they move fast, their pools are shallow, and a few holders often own most of the supply.

## What Risk Desk does

It sets those four numbers per token from market data, proves them against a year of real prices,
and publishes them where a lender's program can read them.

```mermaid
flowchart LR
  CG[CoinGecko onchain API] --> W[Worker]
  W --> DB[(Postgres)]
  DB --> M[Risk model rd-0.1.0]
  M --> R[Replay: flat 75% vs Risk Desk]
  M --> P[Publisher]
  P --> REG[risk_registry program on Solana]
  M --> WEB[Web app: My Bag and Pro]
  R --> WEB
  REG --> WEB
  REG -. read or CPI .-> V[Vanna's program]
  M --> VA[Vanna analytics: Collateral view]
```

### 1. Collect market data

The worker pulls, for 55 Solana tokens, a year of hourly prices, every trading pool with its
reserves and volume, and token info (holders, mint and freeze authority). It stores everything in
Postgres and refreshes hourly (prices, reserves) and daily (pools, holders).

It ignores pools that look fake: a pool counts only with 24h volume of at least 2% of its reserves
and an age of at least 7 days. SOL had pools claiming $1.8B of liquidity; its real depth is $28M.

### 2. Compute the parameters

For each token the model (`packages/engine/src/model.ts`, `rd-0.1.0`) uses the last 90 days of
hourly prices, pool depth and holder data. D99 is the 1-in-100 worst fall within a day (the lowest
point inside the window, or what 30-day volatility implies, whichever is larger).

| Parameter | Rule |
| --- | --- |
| Liquidation bonus | 1% costs plus 1.5 × the 1-in-100 one-hour fall, kept between 4% and 15%. |
| Liquidation threshold | A position liquidated here stays solvent after a D99 fall and paying the bonus: `(1 − D99) / (1 + bonus)`. |
| Max LTV | A new loan at max LTV survives that same fall before it can be liquidated: `threshold × (1 − D99)`. |
| Supply cap | If half of all supply is liquidated at once, selling it into the real pools costs no more than the bonus leaves after fees. |

If the top 10 holders own more than 25%, threshold, LTV and cap are cut (down to ×0.75).

It refuses tokens it cannot price safely and says why: a live mint or freeze authority, under 30
days of history, under $250K of pool depth, or a max LTV under 10%. A refused token gets LTV and
cap 0 but keeps its threshold and bonus, so existing positions can still be closed.

### 3. Prove them with a replay

The replay walks through the past year hour by hour with two lenders and the same borrowers:

- **Flat 75%:** 75% max LTV and 80% threshold for every token.
- **Risk Desk:** the model's numbers, recomputed every hour from only the history up to that hour.

Borrowers arrive every hour, liquidations are sold into the pools with real slippage (crowded
exits cost more), and whatever a sale doesn't cover is bad debt.

**Result (Dec 14 2026, 45 tokens):** the flat rule loses **$14.6M on $1.51B lent**, and loses
money on every one of the 45 tokens. Risk Desk loses **$0** on all of them. On SOL alone the flat
rule loses $5.55M. Most of the protection comes from the supply cap: it keeps forced sales small
enough for the pools to absorb.

### 4. Publish onchain

The publisher writes each token's numbers to the `risk_registry` Solana program: one account per
mint with listable, LTV, threshold, bonus, cap, model version, the hash of the inputs and a
timestamp. The program rejects unsafe sets and older numbers, and exposes `check_loan`,
`check_deposit` and `check_liquidatable` so another program can enforce them in one CPI.

### 5. Show it

- **My Bag** (for users): paste a wallet, see what each token could borrow, the price that would
  liquidate the loan, and how often a fall that size has happened. Plan a loan with sliders and
  open paper loans. Vanna's chameleon shows the loan's health.
- **Pro** (for the risk team): every token's numbers, the reasons behind them, the market inputs,
  whether the onchain copy matches, and the replay charts.
- **Inside Vanna:** Rohit's port runs the same model in Vanna's app at
  `test.longtail.vanna.finance/risk-analytics`, compared against Long Tail's onchain asset weights.

## How it helps Vanna

1. **Less bad debt.** The replay shows the one-size rule losing money on every token over a year,
   and Risk Desk losing none.
2. **Faster, defensible listings.** A new token arrives with parameters, reasons and a year of
   evidence, instead of a debate.
3. **A check on today's settings.** The Collateral view and Pro set Vanna's live settings beside
   the model's recommendation, so gaps are visible.
4. **Numbers that move with the market.** Parameters are recomputed hourly, so they tighten when
   pools dry up or volatility rises, before a crash rather than after.
5. **A path to onchain enforcement.** The numbers already live on Solana; Vanna's program can read
   them or call the checks (see `docs/CONTRACTS.md`).
6. **A user feature.** My Bag explains borrowing power and liquidation risk in plain words, in
   Vanna's brand, and has a share card for social posts.
7. **Transparency.** Every number has its reasons and an inputs hash, so anyone can check how a
   limit was set.

## What is not done

- **Issuer-backed tokens** (JitoSOL, JupSOL, xStocks, XAUt0, syrupUSDC) are refused because their
  mint authority is set. That rule is right for memecoins; known issuers probably need an
  exemption. Decision pending.
- **Stablecoins and LP tokens** that Long Tail lists (USDC, USDT, five LP tokens) are not modelled.
  They need a peg model and an LP valuation. Pro lists them as "Not modelled".
- **Enforcement** needs changes to Vanna's program (`docs/CONTRACTS.md`).
- **Hosting:** the standalone stack is local only; the hosted version is Rohit's in-app port.
