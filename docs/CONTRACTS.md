# Contracts: what exists, and what Vanna would add

Nothing in Vanna's programs has been changed. This page describes Risk Desk's program and the
work on Vanna's side, in order of effort, for whoever owns Vanna's program to decide on.

## What exists today

| Program | Address | State |
| --- | --- | --- |
| `risk_registry` (this repo, Anchor 1.2.2) | `4csoRiAHbF6o6wWPgCjyk5zrzqqbfNNPoyfc93poTvfi` | Built and tested (9 onchain tests). Runs on the local validator only; not deployed to any shared cluster. |
| Vanna core program | `H37YVBG3eGtz89ofd7iDLc2PJgn12778392XeU2QJcGC` | Unchanged. Per-asset `AssetConfig` holds a weight (Long Tail), liquidation bonus, allowed-as-collateral and borrow switches, and a max per margin account. It has no hook to the registry. |

### The registry's account

One `RiskParams` account per collateral mint, at PDA `["params", mint]` under the registry program.
Anchor (Borsh) layout, 136 bytes including the 8-byte discriminator:

| Offset | Field | Type | Meaning |
| ---: | --- | --- | --- |
| 0 | discriminator | `[u8; 8]` | Anchor account discriminator for `RiskParams`. |
| 8 | `mint` | `Pubkey` | The collateral mint. |
| 40 | `listable` | `bool` | False: no new loans or deposits; threshold and bonus still apply to open positions. |
| 41 | `ltv_bps` | `u16` | Max LTV, basis points. |
| 43 | `liq_threshold_bps` | `u16` | Liquidation threshold, basis points. |
| 45 | `liq_bonus_bps` | `u16` | Liquidation bonus, basis points. |
| 47 | `supply_cap` | `u64` | Max total deposited, in the mint's base units. |
| 55 | `inputs_hash` | `[u8; 32]` | SHA-256 of the model inputs behind this set. |
| 87 | `model_version` | `[u8; 16]` | ASCII, zero-padded, e.g. `rd-0.1.0`. |
| 103 | `as_of` | `i64` | Unix time the set was computed for. |
| 111 | `updated_at` | `i64` | Unix time it was written. |
| 119 | `updated_slot` | `u64` | Slot it was written. |
| 127 | `sequence` | `u64` | Times this mint's set has been written. |
| 135 | `bump` | `u8` | PDA bump. |

The program guarantees, on every write: threshold ≤ 95%, bonus ≤ 30%, threshold × (1 + bonus) ≤ 100%
(a position liquidated at the threshold can pay the bonus), LTV > 0 and LTV < threshold when
listable, LTV and cap 0 when not, and `as_of` newer than the stored set. Only the publisher key
can write; only the admin can change the publisher.

### The checks it offers by CPI

| Instruction | Fails unless |
| --- | --- |
| `check_loan(collateral_value, debt_value, max_age_secs)` | the mint is listable, `debt ≤ collateral × ltv`, and the set is no older than `max_age_secs`. |
| `check_deposit(total_supply_after, max_age_secs)` | the mint is listable and total deposits after this one are within `supply_cap`. |
| `check_liquidatable(collateral_value, debt_value, max_age_secs)` | `debt ≥ collateral × threshold`. Works for unlisted mints, so open positions can still be closed. |

Values passed to `check_loan` and `check_liquidatable` must be in the same unit (for example USD
with 6 decimals). Each takes one account: the mint's `RiskParams`.

## What Vanna would add, from least to most work

### Level 0: use the numbers by hand (no contract change)

Vanna's admin sets `AssetConfig` from Risk Desk's recommendations with the instructions it already
has. The Pro page and the Collateral panel show the values to use:

| Vanna setting | Set from Risk Desk |
| --- | --- |
| Long Tail `weight_bps` | The suggested weight: `min(100%, liq_threshold × liquidation line)`. Long Tail has one weight per asset for both health lines, so the threshold maps to a weight; max LTV is then `weight ÷ borrow line`. |
| `liquidation_bonus_bps` | `liq_bonus_bps`. |
| `allowed_as_collateral` / borrow switch | Off when Risk Desk marks the token not listable. |
| `max_collateral_per_margin` | Vanna has a per-account limit, not a total cap. Until there is a total, set the per-account limit to a share of `supply_cap` (a policy choice). |

This is safe to do today and reversible.

### Level 1: enforce the numbers in Vanna's program

Changes to Vanna's core program:

1. **Pass the registry account.** Add the collateral mint's `RiskParams` account to the
   instructions that add collateral, borrow and liquidate.
2. **Validate it.** Check the account is owned by the registry program id, sits at PDA
   `["params", mint]`, and that its `mint` equals the collateral mint. Without these, anyone could
   pass a fake account with generous numbers.
3. **Check it.** Either CPI into `check_deposit`, `check_loan` and `check_liquidatable`, or read the
   fields directly with the layout above (cheaper in compute, no CPI).
4. **Track total deposits per mint.** `check_deposit` needs the total deposited across all
   accounts after this deposit. Vanna tracks a per-account limit; it would need a per-asset total
   (incremented on deposit, decremented on withdraw and liquidation).
5. **Decide the freshness rule.** Pick `max_age_secs` (the publisher writes hourly, so a few hours
   is reasonable). When the set is stale: block new borrows and deposits, but keep repay, withdraw
   within health, and liquidation working, so a stale registry can never trap users.
6. **Decide how LTV and threshold map onto Long Tail's model.** Long Tail uses one weight per asset
   and two account-level health lines. Either keep that and derive the weight from the threshold
   (as in Level 0), or add separate borrow and liquidation weights per asset.
7. **Use the bonus.** Pay liquidators `liq_bonus_bps` from the registry, or keep Vanna's own bonus
   and only use the registry for limits.

Each needs tests on the fork: a borrow above max LTV fails, a deposit over the cap fails, a stale
set blocks new borrows but not liquidation, and a fake params account is rejected.

### Level 2: run the registry for real

1. **Deploy `risk_registry`** to the cluster Vanna's program runs on (the Long Tail fork), from this
   repo (`anchor build`, then deploy with the upgrade authority).
2. **Initialize it** with `initialize(publisher)`; only the upgrade authority can.
3. **Keys.** Move admin and publisher to a multisig (`set_admin`, `set_publisher`). The publisher
   pays rent for new `RiskParams` accounts, so keep it funded.
4. **Run the publisher.** Point the worker's `RPC_URL` and `PUBLISHER_KEYPAIR` at that cluster. It
   publishes after every hourly params run and skips sets that haven't changed.
5. **Monitor.** Alert when a mint's `updated_at` is older than the freshness rule, or when a publish
   fails.

Per the current rule, this repo never deploys or writes to `test.vanna.finance` or Vanna's hosted
fork. Level 2 is for Vanna's team to run once they decide to.

## Open questions for Vanna's program owner

- Enforce in the program (Level 1), or only set `AssetConfig` from the recommendations (Level 0)?
- Should issuer-backed tokens (JitoSOL, JupSOL, xStocks, XAUt0) be exempt from the mint-authority
  refusal before any enforcement goes live? Today they would be blocked.
- Who holds the registry's admin and publisher keys?
