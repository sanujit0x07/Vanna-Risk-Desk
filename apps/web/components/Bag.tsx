"use client";

import { useEffect, useMemo, useState } from "react";
import { amount, pct, price, usd } from "@/lib/format";
import { Status, statusOf } from "./Status";
import { ListBadge, SearchBox, Segments, Stat, TokenMark } from "./ui";
import { HfFace } from "./mascot/hf-face";
import { EmptyChameleon } from "./mascot/empty-chameleon";

/**
 * Vanna's chameleon reads a health factor whose liquidation line is 1.10. Risk Desk's is 1.00 (collateral × threshold ÷ debt),
 * so the value is scaled to put both lines on the same skin colour.
 */
const faceHf = (collateral: number, threshold: number, debt: number) => (debt > 0 ? ((collateral * threshold) / debt) * 1.1 : null);
const hfText = (collateral: number, threshold: number, debt: number) => (debt > 0 ? ((collateral * threshold) / debt).toFixed(2) : "none");

export interface BagToken {
  mint: string;
  symbol: string;
  price: number;
  listable: boolean;
  ltv: number;
  threshold: number;
  reasons: string[];
  /** 201 quantiles of the worst fall within a day, over `days` of history. */
  drawdowns: { quantiles: number[]; days: number } | null;
  replay: { flatRate: number; rdRate: number; hours: number } | null;
}

interface PaperLoan {
  id: string;
  mint: string;
  symbol: string;
  tokens: number;
  debt: number;
  entryPrice: number;
  threshold: number;
  openedAt: number;
}

const FLAT = { ltv: 0.75, threshold: 0.8 };
const LOANS_KEY = "riskdesk.paperLoans.v1";

/** Share of days whose worst fall within the day reached `fall`. */
function shareOfDays(q: number[], fall: number) {
  const i = q.findIndex((x) => x >= fall);
  return i < 0 ? 0 : (q.length - 1 - i) / (q.length - 1);
}

export function Bag({ tokens, demoWallet }: { tokens: BagToken[]; demoWallet: string | null }) {
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [address, setAddress] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [loans, setLoans] = useState<PaperLoan[]>([]);
  const [view, setView] = useState<"held" | "all">("all");
  const [query, setQuery] = useState("");

  useEffect(() => {
    try {
      setLoans(JSON.parse(localStorage.getItem(LOANS_KEY) ?? "[]") as PaperLoan[]);
    } catch {
      setLoans([]);
    }
  }, []);
  const saveLoans = (next: PaperLoan[]) => {
    setLoans(next);
    localStorage.setItem(LOANS_KEY, JSON.stringify(next));
  };

  const rows = tokens.map((t) => {
    const held = Number(amounts[t.mint] ?? "") || 0;
    const value = held * t.price;
    return { t, held, value, canBorrow: t.listable ? value * t.ltv : 0 };
  });
  const total = rows.reduce((s, r) => s + r.value, 0);
  const totalBorrow = rows.reduce((s, r) => s + r.canBorrow, 0);
  const active = rows.find((r) => r.t.mint === selected && r.held > 0) ?? null;
  const heldCount = rows.filter((r) => r.held > 0).length;
  const listableValue = rows.reduce((s, r) => s + (r.t.listable ? r.value : 0), 0);
  const q = query.trim().toLowerCase();
  const shown = rows
    .filter((r) => (view === "held" && heldCount > 0 ? r.held > 0 : true) && (!q || r.t.symbol.toLowerCase().includes(q)))
    .sort((a, b) => b.value - a.value);

  async function loadWallet(addr: string) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/wallet?address=${encodeURIComponent(addr)}`);
      const body = (await res.json()) as { holdings?: { mint: string; amount: number }[]; error?: string };
      if (!res.ok || !body.holdings) throw new Error(body.error ?? "Couldn't read that wallet.");
      const next: Record<string, string> = {};
      for (const h of body.holdings) next[h.mint] = String(Number(h.amount.toPrecision(10)));
      setAmounts(next);
      if (body.holdings.length === 0) setError("This wallet holds none of the tokens Risk Desk tracks.");
      setView(body.holdings.length > 0 ? "held" : "all");
      const top = rows
        .map((r) => ({ mint: r.t.mint, v: (body.holdings!.find((h) => h.mint === r.t.mint)?.amount ?? 0) * r.t.price, ok: r.t.listable }))
        .filter((r) => r.ok && r.v > 0)
        .sort((a, b) => b.v - a.v)[0];
      setSelected(top?.mint ?? null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-8">
      <form
        className="flex flex-col gap-3 sm:flex-row sm:items-center"
        onSubmit={(e) => {
          e.preventDefault();
          if (address.trim()) loadWallet(address.trim());
        }}
      >
        <label htmlFor="wallet" className="sr-only">
          Solana wallet address
        </label>
        <input
          id="wallet"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="Solana wallet address"
          spellCheck={false}
          className="h-12 w-full rounded-xl border border-input bg-surface px-4 font-mono text-[14px] placeholder:font-sans placeholder:text-placeholder sm:max-w-md"
        />
        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={loading || !address.trim()}
            className="bg-brand h-12 flex-1 rounded-xl px-6 text-[16px] font-semibold text-white disabled:opacity-50 sm:flex-none"
          >
            {loading ? "Reading…" : "Check wallet"}
          </button>
          {demoWallet && (
            <button
              type="button"
              onClick={() => {
                setAddress(demoWallet);
                loadWallet(demoWallet);
              }}
              className="h-12 rounded-xl border border-input bg-surface px-4 text-[14px] font-semibold text-violet-600 hover:border-violet-500"
            >
              Use demo wallet
            </button>
          )}
        </div>
      </form>
      {error && <p className="-mt-4 text-[14px] text-red-700">{error}</p>}

      {total > 0 && (
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
          <Stat label="Bag value" value={usd(total)} note={`${heldCount} token${heldCount === 1 ? "" : "s"}`} />
          <Stat label="You can borrow" value={usd(totalBorrow)} note="At each token's max LTV" accent />
          <Stat label="Counts as collateral" value={usd(listableValue)} note={`${pct(total > 0 ? listableValue / total : 0, 0)} of the bag is listable`} />
          <Stat label="Blended max LTV" value={pct(listableValue > 0 ? totalBorrow / listableValue : 0)} note="Across listable holdings" />
        </dl>
      )}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
        <section aria-labelledby="holdings" className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 id="holdings" className="text-[20px] font-semibold">
                Holdings
              </h2>
              <p className="text-[13px] text-paragraph">Type amounts in, or check a wallet. Click a row to plan a loan.</p>
            </div>
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              {heldCount > 0 && (
                <Segments
                  label="Show"
                  value={view}
                  onChange={setView}
                  options={[
                    { id: "held", label: `Held (${heldCount})` },
                    { id: "all", label: `All (${tokens.length})` },
                  ]}
                />
              )}
              <SearchBox value={query} onChange={setQuery} />
            </div>
          </div>
          <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
            <table className="w-full text-[14px]">
              <thead>
                <tr className="bg-head text-left text-[12px] font-semibold whitespace-nowrap text-white">
                  <th className="px-4 py-3">Token</th>
                  <th className="px-3 py-3">Amount</th>
                  <th className="hidden px-4 py-3 text-right sm:table-cell">Price</th>
                  <th className="px-4 py-3 text-right">Value</th>
                  <th className="hidden px-4 py-3 text-right md:table-cell">Max LTV</th>
                  <th className="px-4 py-3 text-right">Borrow</th>
                </tr>
              </thead>
              <tbody>
                {shown.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-[14px] text-paragraph">
                      No token matches “{query}”.
                    </td>
                  </tr>
                )}
                {shown.map(({ t, held, value, canBorrow }) => {
                  const isSel = active?.t.mint === t.mint;
                  const pickable = held > 0 && t.listable;
                  return (
                    <tr
                      key={t.mint}
                      onClick={() => pickable && setSelected(t.mint)}
                      className={`border-t border-line ${pickable ? "cursor-pointer hover:bg-platinum" : ""} ${isSel ? "bg-violet-50 hover:bg-violet-50" : ""}`}
                    >
                      <td className={`px-4 py-2.5 ${isSel ? "shadow-[inset_3px_0_0_#703ae6]" : ""}`}>
                        <div className="flex items-center gap-3">
                          <TokenMark symbol={t.symbol} />
                          <div className="min-w-0">
                            <div className="font-semibold">{t.symbol}</div>
                            {!t.listable && (
                              <div className="mt-0.5">
                                <ListBadge listable={false} title={t.reasons.join(" ")} />
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <input
                          type="number"
                          min={0}
                          step="any"
                          inputMode="decimal"
                          aria-label={`${t.symbol} amount`}
                          value={amounts[t.mint] ?? ""}
                          placeholder="0"
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => {
                            setAmounts({ ...amounts, [t.mint]: e.target.value });
                            if (!selected && Number(e.target.value) > 0 && t.listable) setSelected(t.mint);
                          }}
                          className="num h-9 w-24 rounded-lg border border-input bg-surface px-3 placeholder:text-placeholder focus:border-violet-500 sm:w-32"
                        />
                      </td>
                      <td className="num hidden px-4 py-2.5 text-right text-paragraph sm:table-cell">{price(t.price)}</td>
                      <td className="num px-4 py-2.5 text-right">{held > 0 ? usd(value) : <span className="text-placeholder">–</span>}</td>
                      <td className="num hidden px-4 py-2.5 text-right md:table-cell">{t.listable ? pct(t.ltv) : <span className="text-placeholder">–</span>}</td>
                      <td className="num px-4 py-2.5 text-right font-semibold">
                        {pickable ? usd(canBorrow) : <span className="font-normal text-placeholder">–</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <div className="lg:sticky lg:top-24">
          {active ? (
            <Planner
              key={active.t.mint}
              token={active.t}
              tokens={active.held}
              onOpen={(debt) =>
                saveLoans([
                  {
                    id: crypto.randomUUID(),
                    mint: active.t.mint,
                    symbol: active.t.symbol,
                    tokens: active.held,
                    debt,
                    entryPrice: active.t.price,
                    threshold: active.t.threshold,
                    openedAt: Math.floor(Date.now() / 1000),
                  },
                  ...loans,
                ])
              }
            />
          ) : (
            <div className="rounded-2xl border border-dashed border-input bg-surface/60 px-6 py-10 text-center">
              <EmptyChameleon module="margin" width={104} className="mx-auto mb-4" />
              <p className="text-[16px] font-semibold">Plan a loan</p>
              <p className="mt-1 text-[14px] text-paragraph">Enter an amount for a listable token, or check a wallet, and pick a row.</p>
            </div>
          )}
        </div>
      </div>

      <PaperLoans loans={loans} tokens={tokens} onClose={(id) => saveLoans(loans.filter((l) => l.id !== id))} />
    </div>
  );
}

function Planner({ token: t, tokens: held, onOpen }: { token: BagToken; tokens: number; onOpen: (debt: number) => void }) {
  const value = held * t.price;
  const max = value * t.ltv;
  const [borrow, setBorrow] = useState(() => Math.round(max * 0.5 * 100) / 100);
  const [fall, setFall] = useState(0.2);

  const liqPrice = borrow > 0 ? borrow / (held * t.threshold) : 0;
  const toLiq = borrow > 0 ? 1 - liqPrice / t.price : 1;
  const after = t.price * (1 - fall);
  const status = statusOf(borrow, held * after, t.threshold);
  const history = useMemo(() => (t.drawdowns && borrow > 0 ? shareOfDays(t.drawdowns.quantiles, toLiq) : null), [t.drawdowns, toLiq, borrow]);
  const flatLiq = borrow > 0 ? borrow / (held * FLAT.threshold) : 0;

  return (
    <section aria-labelledby="plan" className="shadow-card rounded-2xl bg-surface p-6">
      <div className="flex items-center gap-3">
        <TokenMark symbol={t.symbol} size={36} />
        <h2 id="plan" className="text-[18px] leading-7 font-semibold sm:text-[20px]">
          Borrow against {amount(held)} {t.symbol}
        </h2>
      </div>
      <p className="mt-1 text-[14px] text-paragraph">
        Worth {usd(value)} at {price(t.price)}. Max LTV {pct(t.ltv)}, liquidation at {pct(t.threshold)}.
      </p>

      <div className="mt-6 space-y-8">
        <div className="space-y-7">
          <Slider
            label="Borrow"
            value={borrow}
            min={0}
            max={max}
            step={max / 200}
            onChange={setBorrow}
            display={`${usd(borrow)}  ·  ${pct(value > 0 ? borrow / value : 0)} LTV`}
          />
          <Slider
            label={`If ${t.symbol} falls`}
            value={fall}
            min={0}
            max={0.9}
            step={0.01}
            onChange={setFall}
            display={`${pct(fall, 0)}  ·  to ${price(after)}`}
          />
          <button
            type="button"
            disabled={borrow <= 0}
            onClick={() => onOpen(borrow)}
            className="h-11 w-full rounded-xl border border-violet-500 px-5 text-[14px] font-semibold text-violet-600 hover:bg-violet-50 disabled:opacity-40"
          >
            Open paper loan
          </button>
        </div>

        <dl className="grid grid-cols-2 content-start gap-x-6 gap-y-6 border-t border-line pt-6">
          <div>
            <dt className="text-[12px] font-semibold text-paragraph">Liquidation price</dt>
            <dd className="num mt-1 text-[24px] leading-9 font-semibold">{borrow > 0 ? price(liqPrice) : "–"}</dd>
            <dd className="text-[12px] text-paragraph">{borrow > 0 ? `${pct(toLiq)} below today` : "Nothing borrowed"}</dd>
          </div>
          <div>
            <dt className="text-[12px] font-semibold text-paragraph">After a {pct(fall, 0)} fall</dt>
            <dd className="mt-2 flex items-center gap-3">
              <HfFace
                hf={faceHf(held * after, t.threshold, borrow)}
                size={44}
                label={`Health ${hfText(held * after, t.threshold, borrow)} after a ${pct(fall, 0)} fall`}
              />
              <span className="flex flex-col gap-0.5">
                <Status status={status} />
                <span className="num text-[12px] text-paragraph">Health {hfText(held * after, t.threshold, borrow)}</span>
              </span>
            </dd>
            <dd className="mt-1 text-[12px] text-paragraph">
              LTV {pct(borrow > 0 ? borrow / (held * after) : 0)} against a {pct(t.threshold)} threshold
            </dd>
          </div>
          <div className="col-span-2 border-t border-line pt-5">
            <dt className="text-[12px] font-semibold text-paragraph">How often has that happened?</dt>
            <dd className="mt-1 text-[14px] leading-[21px]">
              {history == null || !t.drawdowns
                ? "Not enough price history."
                : toLiq <= 0
                  ? "You'd be liquidated at today's price."
                  : history === 0
                    ? `${t.symbol} never fell ${pct(toLiq, 0)} or more within a day over the last ${Math.round(t.drawdowns.days)} days.`
                    : `${t.symbol} fell ${pct(toLiq, 0)} or more within a day on ${history < 0.001 ? "under 0.1%" : pct(history)} of days over the last ${Math.round(t.drawdowns.days)} days.`}
            </dd>
          </div>
          {t.replay && (
            <div className="col-span-2 border-t border-line pt-5">
              <dt className="text-[12px] font-semibold text-paragraph">Against a flat 75% lender</dt>
              <dd className="mt-1 text-[14px] leading-[21px]">
                It would lend you up to {usd(value * FLAT.ltv)} and liquidate this loan at {borrow > 0 ? price(flatLiq) : "–"}. Over{" "}
                {Math.round(t.replay.hours / 24)} days of {t.symbol} history that rule lost {pct(t.replay.flatRate, 2)} of what it lent;
                Risk Desk&apos;s parameters lost {t.replay.rdRate === 0 ? "nothing" : pct(t.replay.rdRate, 2)}.
              </dd>
            </div>
          )}
        </dl>
      </div>
    </section>
  );
}

function Slider(p: { label: string; value: number; min: number; max: number; step: number; display: string; onChange: (v: number) => void }) {
  const id = p.label.replace(/\W+/g, "-").toLowerCase();
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <label htmlFor={id} className="text-[14px] font-semibold">
          {p.label}
        </label>
        <span className="num text-[13px] text-paragraph">{p.display}</span>
      </div>
      <input
        id={id}
        type="range"
        min={p.min}
        max={p.max}
        step={p.step}
        value={p.value}
        onChange={(e) => p.onChange(Number(e.target.value))}
        style={{ ["--fill" as string]: `${p.max > p.min ? ((p.value - p.min) / (p.max - p.min)) * 100 : 0}%` }}
        className="mt-4 w-full"
      />
    </div>
  );
}

function PaperLoans({ loans, tokens, onClose }: { loans: PaperLoan[]; tokens: BagToken[]; onClose: (id: string) => void }) {
  if (loans.length === 0) return null;
  return (
    <section aria-labelledby="paper">
      <h2 id="paper" className="mb-1 text-[20px] font-semibold">
        Paper loans
      </h2>
      <p className="mb-3 text-[14px] text-paragraph">Saved in this browser. Marked to the latest Risk Desk price.</p>
      <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
        <table className="w-full text-[14px]">
          <thead>
            <tr className="bg-head text-left text-[12px] font-semibold whitespace-nowrap text-white">
              <th className="px-4 py-3">Collateral</th>
              <th className="px-4 py-3 text-right">Borrowed</th>
              <th className="hidden px-4 py-3 text-right sm:table-cell">Opened at</th>
              <th className="px-4 py-3 text-right">Price now</th>
              <th className="px-4 py-3 text-right">Liquidation</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {loans.map((l) => {
              const now = tokens.find((t) => t.mint === l.mint)?.price ?? l.entryPrice;
              const liq = l.debt / (l.tokens * l.threshold);
              return (
                <tr key={l.id} className="border-t border-line">
                  <td className="px-4 py-3">
                    <span className="num">{amount(l.tokens)}</span> <span className="font-semibold">{l.symbol}</span>
                  </td>
                  <td className="num px-4 py-3 text-right">{usd(l.debt)}</td>
                  <td className="num hidden px-4 py-3 text-right sm:table-cell">{price(l.entryPrice)}</td>
                  <td className="num px-4 py-3 text-right">{price(now)}</td>
                  <td className="num px-4 py-3 text-right">{price(liq)}</td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-2">
                      <HfFace hf={faceHf(l.tokens * now, l.threshold, l.debt)} size={28} label={`Health ${hfText(l.tokens * now, l.threshold, l.debt)}`} />
                      <Status status={statusOf(l.debt, l.tokens * now, l.threshold)} />
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button type="button" onClick={() => onClose(l.id)} className="text-[12px] font-semibold text-paragraph hover:text-ink">
                      Close
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
