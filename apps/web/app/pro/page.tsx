import type { Metadata } from "next";
import Link from "next/link";
import { ReplayCharts } from "@/components/ReplayCharts";
import { ParamsTable, type ParamsRow } from "@/components/ParamsTable";
import { getOnchain, getReplay, getTokens, type ReplaySummary } from "@/lib/data";
import { day, pct, usd } from "@/lib/format";
import { Stat } from "@/components/ui";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Parameters and proof",
  description: "Per-token lending parameters from the Risk Desk model, the onchain registry that holds them, and a year-long replay against a flat 75% LTV rule.",
  alternates: { canonical: "/pro" },
  openGraph: {
    type: "website",
    siteName: "Risk Desk",
    url: "/pro",
    title: "Parameters and proof · Risk Desk",
    description: "Per-token lending parameters, the onchain registry that holds them, and a year-long replay against a flat 75% LTV rule.",
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "Risk Desk by Vanna" }],
  },
};

export default async function ProPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const tokens = await getTokens();
  const onchain = await getOnchain(tokens.map((t) => t.mint));

  const rows: ParamsRow[] = tokens.map((t) => {
    const o = onchain ? onchain[t.mint] : undefined;
    let chain: ParamsRow["chain"];
    if (o === undefined) chain = { state: "unreachable" };
    else if (o === null) chain = { state: "missing" };
    else {
      const same =
        o.inputsHash === t.inputsHash &&
        o.ltvBps === t.params.ltvBps &&
        o.liqThresholdBps === t.params.liqThresholdBps &&
        o.liqBonusBps === t.params.liqBonusBps &&
        o.supplyCap === t.params.supplyCap;
      chain = { state: same ? "match" : o.asOf < t.asOf ? "behind" : "differs", sequence: o.sequence, asOf: o.asOf };
    }
    return {
      mint: t.mint,
      symbol: t.symbol,
      listable: t.params.listable,
      reasons: t.reasons,
      ltvBps: t.params.ltvBps,
      thresholdBps: t.params.liqThresholdBps,
      bonusBps: t.params.liqBonusBps,
      capUsd: t.metrics.supplyCapUsd,
      drop99: t.metrics.drop99Liq,
      depthUsd: t.metrics.depthUsd,
      concentration: t.metrics.concentration,
      historyDays: t.metrics.historyDays,
      inputsHash: t.inputsHash,
      asOf: t.asOf,
      chain,
    };
  });

  const { token } = await searchParams;
  const selected = tokens.find((t) => t.symbol === token?.toUpperCase()) ?? tokens[0];
  const replay = selected ? await getReplay(selected.mint) : null;
  const modelVersion = tokens[0]?.modelVersion ?? "";
  const listable = rows.filter((r) => r.listable).length;
  const inSync = rows.filter((r) => r.chain.state === "match").length;
  const capTotal = rows.reduce((s, r) => s + (r.listable ? r.capUsd : 0), 0);

  return (
    <div className="space-y-10">
      <div className="max-w-2xl">
        <h1 className="text-[28px] leading-[42px] font-semibold sm:text-[34px] sm:leading-[51px]">Parameters and proof</h1>
        <p className="mt-2 text-[16px] leading-6 text-paragraph">
          What the model sets for each token, whether the onchain registry holds the same numbers, and how those numbers
          would have done over the past year against a flat 75% rule. Model {modelVersion}.
        </p>
      </div>

      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
        <Stat label="Tokens scored" value={rows.length} note={`Model ${modelVersion}`} />
        <Stat label="Listable" value={listable} note={`${rows.length - listable} refused`} accent />
        <Stat label="Registry in sync" value={onchain ? `${inSync}/${rows.length}` : "–"} note={onchain ? "Onchain matches the model" : "RPC unreachable"} />
        <Stat label="Total supply caps" value={usd(capTotal)} note="Across listable tokens" />
      </dl>

      <section aria-labelledby="params">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="params" className="text-[20px] font-semibold">
            Parameters
          </h2>
          <p className="text-[14px] text-paragraph">
            {onchain ? "Registry read just now." : "Registry RPC unreachable, so onchain values are not shown."}
          </p>
        </div>
        <ParamsTable rows={rows} />
      </section>

      <section aria-labelledby="replay" id="replay" className="scroll-mt-24">
        <h2 id="replay" className="text-[20px] font-semibold">
          Replay
        </h2>
        <p className="mt-1 max-w-3xl text-[14px] leading-[21px] text-paragraph">
          The same borrowers, hour by hour, under two lenders: one with a flat 75% max LTV and 80% threshold, one using Risk
          Desk parameters recomputed every hour from the history up to that hour.
        </p>

        <nav aria-label="Token" className="mt-5 flex flex-wrap gap-2">
          {tokens.map((t) => {
            const on = t.mint === selected?.mint;
            return (
              <Link
                key={t.mint}
                href={`/pro?token=${t.symbol}`}
                scroll={false}
                aria-current={on ? "true" : undefined}
                className={`h-9 rounded-lg border px-4 text-[14px] leading-9 font-semibold ${
                  on ? "border-violet-500 bg-violet-50 text-violet-700" : "border-input bg-surface text-ink hover:border-violet-500"
                }`}
              >
                {t.symbol}
              </Link>
            );
          })}
        </nav>

        {!replay ? (
          <p className="mt-6 rounded-2xl border border-dashed border-input px-6 py-8 text-[14px] text-paragraph">
            No replay stored for {selected?.symbol ?? "this token"} yet. Run <code className="num">npm run replay</code> in
            the worker.
          </p>
        ) : (
          <>
            <p className="mt-5 text-[14px] text-paragraph">
              {selected!.symbol}, {day(replay.series.ts[0]!)} to {day(replay.series.ts.at(-1)!)} ({Math.round(replay.hours / 24)}{" "}
              days). Run {day(replay.runAt)}.
            </p>
            <Tiles flat={replay.flat} rd={replay.riskDesk} />
            <ReplayCharts symbol={selected!.symbol} series={replay.series} />
            <Method market={replay.market} />
          </>
        )}
      </section>
    </div>
  );
}

function Tiles({ flat, rd }: { flat: ReplaySummary; rd: ReplaySummary }) {
  const tiles = [
    {
      label: "Bad debt",
      flat: usd(flat.badDebtUsd),
      rd: usd(rd.badDebtUsd),
      flatNote: `${pct(flat.badDebtRate, 2)} of lent`,
      rdNote: `${pct(rd.badDebtRate, 2)} of lent`,
    },
    {
      label: "Liquidations",
      flat: flat.liquidations.toLocaleString("en-US"),
      rd: rd.liquidations.toLocaleString("en-US"),
      flatNote: null,
      rdNote: null,
    },
    {
      label: "Lent",
      flat: usd(flat.originatedUsd),
      rd: usd(rd.originatedUsd),
      flatNote: null,
      rdNote: `${pct(rd.originatedUsd / flat.originatedUsd, 0)} of flat, held to the supply cap`,
    },
  ];
  return (
    <dl className="mt-4 grid gap-4 md:grid-cols-3">
      {tiles.map((t) => (
        <div key={t.label} className="rounded-2xl border border-line bg-surface p-5">
          <dt className="text-[12px] font-semibold text-paragraph">{t.label}</dt>
          <dd className="mt-3 space-y-3">
            <TileRow name="Flat 75%" color="#FC5457" value={t.flat} note={t.flatNote} />
            <TileRow name="Risk Desk" color="#703AE6" value={t.rd} note={t.rdNote} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

function TileRow({ name, color, value, note }: { name: string; color: string; value: string; note: string | null }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="flex items-center gap-2 text-[14px]">
          <span aria-hidden className="inline-block h-[2px] w-4 rounded-full" style={{ background: color }} />
          {name}
        </span>
        <span className="num text-[20px] font-semibold">{value}</span>
      </div>
      {note && <p className="text-right text-[12px] text-paragraph">{note}</p>}
    </div>
  );
}

function Method({ market }: { market: Record<string, unknown> }) {
  const n = (k: string) => Number(market[k]);
  return (
    <details className="mt-6 max-w-3xl text-[14px] leading-[21px] text-paragraph">
      <summary className="cursor-pointer font-semibold text-ink">How the replay works</summary>
      <ul className="mt-3 list-disc space-y-2 pl-5">
        <li>
          Every hour, borrowers bring collateral worth {pct(n("demandShareOfDepth"), 1)} of pool depth and borrow at the
          lender&apos;s max LTV. Loans are repaid after {n("loanLifeHours") / 24} days unless liquidated first.
        </li>
        <li>
          A loan past its threshold is sold {n("liqDelayHours")} hour later. The sale pays slippage on everything liquidated
          in that hour together, so crowded exits cost more. Debt the sale does not cover is bad debt.
        </li>
        <li>
          Risk Desk sees only history up to each hour, after {n("warmupDays")} days of warm-up. Its supply cap turns away new
          collateral once the collateral it holds reaches the cap.
        </li>
        <li>
          Pool depth is not kept historically, so past depth is today&apos;s depth scaled by the square root of the price
          ratio{Number.isFinite(n("depthHoursEstimated")) ? ` (${n("depthHoursEstimated").toLocaleString("en-US")} hours estimated this way)` : ""}.
        </li>
        <li>
          Risk Desk lends much less, and that is where most of the safety comes from: the cap keeps forced sales small enough
          for the pool to absorb.
        </li>
      </ul>
    </details>
  );
}
