"use client";

import { Fragment, useState } from "react";
import { ListBadge, SearchBox, Segments, TokenMark } from "./ui";
import { bps, pct, shortKey, usd, utc } from "@/lib/format";

export interface ParamsRow {
  mint: string;
  symbol: string;
  listable: boolean;
  reasons: string[];
  ltvBps: number;
  thresholdBps: number;
  bonusBps: number;
  capUsd: number;
  drop99: number;
  depthUsd: number;
  concentration: number;
  historyDays: number;
  inputsHash: string;
  asOf: number;
  chain:
    | { state: "unreachable" }
    | { state: "missing" }
    | { state: "match" | "behind" | "differs"; sequence: number; asOf: number };
}

const CHAIN: Record<ParamsRow["chain"]["state"], { label: string; mark: string }> = {
  match: { label: "Matches", mark: "rounded-full bg-blue-800" },
  behind: { label: "Older set", mark: "rotate-45 bg-red-500" },
  differs: { label: "Differs", mark: "bg-red-700" },
  missing: { label: "Not published", mark: "border border-gray-500" },
  unreachable: { label: "Unknown", mark: "border border-gray-500" },
};

type SortKey = "depth" | "ltv" | "cap" | "drop";
const SORTS: Record<SortKey, (r: ParamsRow) => number> = {
  depth: (r) => r.depthUsd,
  ltv: (r) => (r.listable ? r.ltvBps : -1),
  cap: (r) => (r.listable ? r.capUsd : -1),
  drop: (r) => r.drop99,
};

/** The model's latest numbers per token, and whether the registry holds the same. */
export function ParamsTable({ rows }: { rows: ParamsRow[] }) {
  const [filter, setFilter] = useState<"all" | "listable" | "not">("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "depth", dir: -1 });
  const [open, setOpen] = useState<string | null>(null);
  const listable = rows.filter((r) => r.listable).length;
  const q = query.trim().toLowerCase();
  const shown = rows
    .filter((r) => (filter === "all" ? true : filter === "listable" ? r.listable : !r.listable))
    .filter((r) => !q || r.symbol.toLowerCase().includes(q) || r.mint.toLowerCase().startsWith(q))
    .sort((a, b) => sort.dir * (SORTS[sort.key](a) - SORTS[sort.key](b)));
  const th = (key: SortKey, label: string, title?: string, extra = "") => (
    <th className={`px-4 py-3 text-right ${extra}`} title={title} aria-sort={sort.key === key ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
      <button
        type="button"
        onClick={() => setSort((s) => ({ key, dir: s.key === key ? ((-s.dir) as 1 | -1) : -1 }))}
        className="inline-flex items-center gap-1 font-semibold hover:text-violet-100"
      >
        {label}
        <span aria-hidden className={sort.key === key ? "opacity-100" : "opacity-30"}>
          {sort.key === key && sort.dir === 1 ? "▲" : "▼"}
        </span>
      </button>
    </th>
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Segments
          label="Filter"
          value={filter}
          onChange={setFilter}
          options={[
            { id: "all", label: `All (${rows.length})` },
            { id: "listable", label: `Listable (${listable})` },
            { id: "not", label: `Not listed (${rows.length - listable})` },
          ]}
        />
        <SearchBox value={query} onChange={setQuery} placeholder="Search symbol or mint" />
      </div>
      <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
        <table className="w-full text-[14px]">
          <thead>
            <tr className="bg-head text-left text-[12px] font-semibold whitespace-nowrap text-white">
              <th className="sticky left-0 z-10 bg-head px-4 py-3">Token</th>
              {th("ltv", "Max LTV")}
              <th className="px-4 py-3 text-right">Liq. threshold</th>
              <th className="hidden px-4 py-3 text-right sm:table-cell">Bonus</th>
              {th("cap", "Supply cap")}
              {th("drop", "Worst day (p99)", "99th-percentile worst fall over 24 hours", "hidden md:table-cell")}
              {th("depth", "Pool depth", "Combined depth of the top pools", "hidden md:table-cell")}
              <th className="px-4 py-3">Registry</th>
              <th className="hidden px-4 py-3 lg:table-cell">Inputs hash</th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-paragraph">
                  No token matches.
                </td>
              </tr>
            )}
            {shown.map((r) => {
              const c = CHAIN[r.chain.state];
              const isOpen = open === r.mint;
              return (
                <Fragment key={r.mint}>
                  <tr
                    onClick={() => setOpen(isOpen ? null : r.mint)}
                    className={`group cursor-pointer border-t border-line whitespace-nowrap transition-colors hover:bg-platinum ${isOpen ? "bg-platinum" : ""}`}
                  >
                    <td className="sticky left-0 z-10 bg-surface px-4 py-3 transition-colors group-hover:bg-platinum">
                      <div className="flex items-center gap-3">
                        <TokenMark symbol={r.symbol} />
                        <div>
                          <div className="flex items-center gap-2 font-semibold">
                            {r.symbol}
                            <span aria-hidden className={`text-[10px] text-placeholder transition-transform ${isOpen ? "rotate-180" : ""}`}>
                              ▼
                            </span>
                          </div>
                          <div className="num text-[12px] text-paragraph" title={r.mint}>
                            {shortKey(r.mint)}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="num px-4 py-3 text-right font-semibold">{r.listable ? bps(r.ltvBps) : <ListBadge listable={false} />}</td>
                    <td className="num px-4 py-3 text-right">{bps(r.thresholdBps)}</td>
                    <td className="num hidden px-4 py-3 text-right sm:table-cell">{bps(r.bonusBps)}</td>
                    <td className="num px-4 py-3 text-right">{r.listable ? usd(r.capUsd) : <span className="text-placeholder">–</span>}</td>
                    <td className="num hidden px-4 py-3 text-right md:table-cell">{pct(r.drop99)}</td>
                    <td className="num hidden px-4 py-3 text-right md:table-cell">{usd(r.depthUsd)}</td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-2 font-semibold">
                        <span aria-hidden className={`inline-block size-2.5 ${c.mark}`} />
                        {c.label}
                      </span>
                    </td>
                    <td className="num hidden px-4 py-3 text-[12px] text-paragraph lg:table-cell" title={r.inputsHash}>
                      {r.inputsHash.slice(0, 12)}
                    </td>
                  </tr>
                  {isOpen && (
                    <tr className="border-t border-line bg-platinum">
                      <td colSpan={9} className="px-4 py-4">
                        <div className="sticky left-4 grid max-w-[calc(100vw-4.5rem)] gap-4 text-[13px] whitespace-normal sm:max-w-none sm:grid-cols-3">
                          <div>
                            <div className="text-[12px] font-semibold text-paragraph">Why these numbers</div>
                            {r.reasons.length ? (
                              <ul className="mt-1 list-disc space-y-1 pl-4">
                                {r.reasons.map((x) => (
                                  <li key={x}>{x}</li>
                                ))}
                              </ul>
                            ) : (
                              <p className="mt-1">No haircuts or refusals applied.</p>
                            )}
                          </div>
                          <div>
                            <div className="text-[12px] font-semibold text-paragraph">Market</div>
                            <p className="mt-1">
                              Pool depth <span className="num">{usd(r.depthUsd)}</span>
                              {r.concentration < 1 ? `, holders haircut ${pct(1 - r.concentration, 0)}` : ""}. Worst day at p99{" "}
                              <span className="num">{pct(r.drop99)}</span> over {Math.round(r.historyDays)} days of history.
                            </p>
                          </div>
                          <div>
                            <div className="text-[12px] font-semibold text-paragraph">Onchain</div>
                            <p className="mt-1">
                              {"sequence" in r.chain ? `Set #${r.chain.sequence}, published ${utc(r.chain.asOf)}.` : c.label + "."} Computed{" "}
                              {utc(r.asOf)}. Inputs hash <span className="num break-all">{r.inputsHash}</span>.
                            </p>
                            <a href={`/pro?token=${r.symbol}#replay`} className="mt-2 inline-block font-semibold text-violet-600 hover:text-violet-700">
                              See the replay for {r.symbol} →
                            </a>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
