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

/** The model's latest numbers per token, and whether the registry holds the same. */
export function ParamsTable({ rows }: { rows: ParamsRow[] }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-line bg-white">
      <table className="w-full text-[14px]">
        <thead>
          <tr className="bg-head text-left text-[12px] font-semibold whitespace-nowrap text-white">
            <th className="px-4 py-3">Token</th>
            <th className="px-4 py-3 text-right">Max LTV</th>
            <th className="px-4 py-3 text-right">Liq. threshold</th>
            <th className="px-4 py-3 text-right">Bonus</th>
            <th className="px-4 py-3 text-right">Supply cap</th>
            <th className="px-4 py-3 text-right" title="99th-percentile worst fall over 24 hours">
              Worst day (p99)
            </th>
            <th className="px-4 py-3 text-right" title="Combined depth of the top pools">
              Pool depth
            </th>
            <th className="px-4 py-3">Registry</th>
            <th className="px-4 py-3">Inputs hash</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const c = CHAIN[r.chain.state];
            return (
              <tr key={r.mint} className="border-t border-line align-top whitespace-nowrap">
                <td className="px-4 py-3">
                  <div className="font-semibold">{r.symbol}</div>
                  <div className="num text-[12px] text-paragraph" title={r.mint}>
                    {shortKey(r.mint)}
                  </div>
                  {!r.listable && (
                    <ul className="mt-1 text-[12px] whitespace-normal text-red-700">
                      {r.reasons.map((x) => (
                        <li key={x}>{x}</li>
                      ))}
                    </ul>
                  )}
                </td>
                <td className="num px-4 py-3 text-right font-semibold">{r.listable ? bps(r.ltvBps) : "Not listed"}</td>
                <td className="num px-4 py-3 text-right">{bps(r.thresholdBps)}</td>
                <td className="num px-4 py-3 text-right">{bps(r.bonusBps)}</td>
                <td className="num px-4 py-3 text-right">{r.listable ? usd(r.capUsd) : "–"}</td>
                <td className="num px-4 py-3 text-right">{pct(r.drop99)}</td>
                <td className="num px-4 py-3 text-right">
                  {usd(r.depthUsd)}
                  {r.concentration < 1 && (
                    <div className="font-sans text-[12px] text-paragraph">holders haircut {pct(1 - r.concentration, 0)}</div>
                  )}
                </td>
                <td className="px-4 py-3">
                  <span className="inline-flex items-center gap-2 font-semibold">
                    <span aria-hidden className={`inline-block size-2.5 ${c.mark}`} />
                    {c.label}
                  </span>
                  {"sequence" in r.chain && (
                    <div className="text-[12px] text-paragraph">
                      #{r.chain.sequence}, {utc(r.chain.asOf)}
                    </div>
                  )}
                </td>
                <td className="num px-4 py-3 text-[12px] text-paragraph" title={r.inputsHash}>
                  {r.inputsHash.slice(0, 12)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
