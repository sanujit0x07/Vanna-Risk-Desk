import type { Metadata } from "next";
import { Bag, type BagToken } from "@/components/Bag";
import { getDayDrawdowns, getReplaySummaries, getTokens } from "@/lib/data";
import { utc } from "@/lib/format";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { absolute: "Risk Desk by Vanna: borrow against your bag" },
  description: "See what you could borrow against each Solana token you hold, the price that would liquidate you, and how often a fall that size has happened.",
};

export default async function MyBagPage() {
  const [tokens, replays] = await Promise.all([getTokens(), getReplaySummaries()]);
  const bagTokens: BagToken[] = await Promise.all(
    tokens.map(async (t) => ({
      mint: t.mint,
      symbol: t.symbol,
      price: t.metrics.priceUsd,
      listable: t.params.listable,
      ltv: t.params.ltvBps / 10_000,
      threshold: t.params.liqThresholdBps / 10_000,
      reasons: t.reasons,
      drawdowns: await getDayDrawdowns(t.mint),
      replay: replays[t.mint] ? { flatRate: replays[t.mint]!.flat.badDebtRate, rdRate: replays[t.mint]!.riskDesk.badDebtRate, hours: replays[t.mint]!.hours } : null,
    })),
  );
  const asOf = Math.max(...tokens.map((t) => t.asOf));

  return (
    <div className="space-y-10">
      <div className="max-w-2xl">
        <h1 className="text-[28px] leading-[42px] font-semibold sm:text-[34px] sm:leading-[51px]">Borrow against your bag</h1>
        <p className="mt-2 text-[16px] leading-6 text-paragraph">
          See what you could borrow against each token, the price that would liquidate you, and how often a fall that size
          has happened in a day. Parameters as of {utc(asOf)}.
        </p>
      </div>
      <Bag tokens={bagTokens} demoWallet={process.env.DEMO_WALLET ?? null} />
    </div>
  );
}
