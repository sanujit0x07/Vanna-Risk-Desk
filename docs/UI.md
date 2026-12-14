# Risk Desk UI, and how Vanna can adopt it

Risk Desk's web app (`apps/web`) was redesigned on Dec 14 2026 in Vanna's brand. This page shows
what it looks like, lists what it does, and explains how Vanna's team can bring the same UI into
the Risk Desk screens Rohit ported into Vanna's app
(`test.longtail.vanna.finance/risk-analytics`). Nothing here has been pushed to Vanna's repo; the
patches in `docs/vanna/` are there for the team to review and apply themselves.

## Screens

| My Bag, light | My Bag, dark |
| --- | --- |
| ![My Bag in light mode](images/my-bag-light.png) | ![My Bag in dark mode](images/my-bag-dark.png) |

| Pro, dark | Phone |
| --- | --- |
| ![Pro in dark mode](images/pro-dark.png) | ![My Bag on a phone](images/my-bag-phone-dark.png) ![Pro on a phone](images/pro-phone-light.png) |

Link preview (Open Graph and Twitter card), drawn from live numbers:

![Share card](images/share-card.png)

## What the UI does

### My Bag (`/`)

- **Wallet check.** Paste a Solana address, or use the demo wallet, to fill in holdings. Amounts
  can also be typed in by hand.
- **Headline numbers.** Bag value, how much can be borrowed at each token's max LTV, how much of
  the bag counts as collateral, and the blended max LTV.
- **Holdings table.** Held/All filter, search, rows sorted by value, token logos (Vanna's own art,
  else a monogram), and "Not listed" badges whose hover text gives the model's reasons.
- **Loan planner,** beside the table and sticky on desktop. A borrow slider and a "what if the
  price falls" slider show the liquidation price, how far below today it is, the loan's status
  after the fall, how often a fall that size has happened in a day, and what a flat 75% lender
  would have done on the same token.
- **Vanna's chameleon.** Its skin follows the planned loan's health (violet when healthy, red near
  liquidation) and its eyes follow the pointer. It sleeps in the empty planner, and each paper loan
  shows its own face.
- **Paper loans.** Open a pretend loan and watch it marked to the latest price.

### Pro (`/pro`)

- **Summary strip.** Tokens scored, listable count, how many match the onchain registry, total
  supply caps.
- **Parameters table.** All/Listable/Not listed filter (plus "On Long Tail" in Vanna's version), search by symbol or mint, sortable columns
  (max LTV, supply cap, worst day, pool depth), and a sticky token column on small screens.
- **"Why these numbers".** Click a row to see the model's reasons, the market inputs (pool depth,
  holder haircut, worst day at p99), the onchain set and inputs hash, and a link to that token's
  replay.
- **Replay.** Per token: bad debt, liquidations and amount lent for a flat 75% lender against Risk
  Desk, with charts.

### Throughout

- **Dark and light mode,** remembered per browser, applied before the page paints.
- **Brand.** Plus Jakarta Sans, violet #703AE6, the brand gradient only on the main action,
  #111827 table headers, status shown with a shape and a word, never colour alone.
- **Metadata.** Titles, descriptions, canonical links, Open Graph and Twitter cards, theme colours,
  icons and a web manifest. The share card is rendered from current numbers.

## Adopting it in Vanna's app

Rohit's port lives in `vannafinance/Vanna_Finance_Backend` on `vanna-long-tail`:
`apps/solana/app/risk-analytics/` and `apps/solana/components/riskdesk/`. It already uses Vanna's
site theme (`.v3` tokens mapped to `--rd-*` in `riskdesk.css`), so dark mode comes from Vanna's own
toggle and nothing global changes.

### Patch 1: the redesign (`docs/vanna/risk-analytics-ui.patch`)

Two commits made against `vanna-long-tail` at `cebab6d`, applied together with `git am`. They change
only Risk Desk files:

| File | Change |
| --- | --- |
| `components/riskdesk/ui.tsx` | New: token marks (Long Tail's icon, else `public/logos-v3`, else a monogram), stat cards, segment filter, search box, listable badge. |
| `components/riskdesk/bag.tsx` | The My Bag layout above, on Rohit's data model. Keeps "Use my wallet", the Long Tail badge, and paper loans held in memory only. Uses `@vanna/shared/mascot` for the chameleon. |
| `components/riskdesk/params-table.tsx` | Filters, search, sorting and expandable rows. Rohit's "Long Tail now" and "Suggested weight" columns are kept. |
| `components/riskdesk/pro.tsx` | Summary strip (tokens, listable, on Long Tail, total caps); replay heading is the `#replay` anchor. |
| `lib/riskdesk/server/store.ts`, `lib/riskdesk/types.ts` | The summary also returns Long Tail's collateral that the model doesn't cover (USDC, USDT, LP tokens), with its onchain weight. |
| `components/riskdesk/params-table.tsx` (second commit) | "On Long Tail" filter, and "Not modelled" rows for that collateral with the reason (stablecoin, LP token, not tracked), so Pro lists everything on `/analytics/collateral`. |
| `components/riskdesk/riskdesk.css` | Filled range slider. |
| `app/risk-analytics/page.tsx` | Passes the token icon through. |
| `app/risk-analytics/layout.tsx`, `pro/layout.tsx` | Titles, descriptions, Open Graph text. |

```bash
git checkout -b feat/risk-desk-ui origin/vanna-long-tail
git am /path/to/Vanna-Risk-Desk/docs/vanna/risk-analytics-ui.patch
npx tsc --noEmit -p apps/solana
```

It type-checks with no errors in these files. It has **not been viewed in a browser** yet; check
both pages in light and dark before deploying.

### Patch 2: Risk Desk on the Collateral view (`docs/vanna/collateral-panel.patch`)

Made against `main`; also on the branch `feat/risk-desk-collateral`. Adds a "Risk Desk
recommendations" table under Asset settings on `/analytics/collateral`, read from a Risk Desk
server named by `RISK_DESK_URL`. It is hidden when that variable is unset.

For the Long Tail site there is no separate Risk Desk server: Rohit's port computes the numbers
inside Vanna's app. To show them on Long Tail's Collateral view, feed this panel from
`useRiskDeskSummary()` (`hooks/use-riskdesk.ts`) instead of `useRiskDeskParams()`, matching assets
by mint. That removes the need for `RISK_DESK_URL`.

## Running the standalone UI

See `docs/HANDOVER.md` section 5. In short: `anchor build`, `cp .env.example .env` (set `CG_KEY`),
`docker compose up -d --build`, then open `http://localhost:3001`.
