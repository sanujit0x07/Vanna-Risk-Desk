"use client";

import { useEffect, useMemo, useState } from "react";
import { amount, pct, price, usd } from "@/lib/format";
import { Status, statusOf } from "./Status";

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
    <div className="space-y-10">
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
          className="h-12 w-full rounded-xl border border-input bg-white px-4 font-mono text-[14px] placeholder:font-sans placeholder:text-placeholder sm:max-w-md"
        />
        <button
          type="submit"
          disabled={loading || !address.trim()}
          className="bg-brand h-12 rounded-xl px-6 text-[16px] font-semibold text-white disabled:opacity-50"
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
            className="h-12 px-2 text-[14px] font-semibold text-violet-600 hover:text-violet-700"
          >
            Use demo wallet
          </button>
        )}
      </form>
      {error && <p className="-mt-6 text-[14px] text-red-700">{error}</p>}

      <section aria-labelledby="holdings">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 id="holdings" className="text-[20px] font-semibold">
            Holdings
          </h2>
          <p className="text-[14px] text-paragraph">Or type amounts in. Click a row to plan a loan.</p>
        </div>
        <div className="overflow-x-auto rounded-2xl border border-line bg-white">
          <table className="w-full text-[14px]">
            <thead>
              <tr className="bg-head text-left text-[12px] font-semibold text-white">
                <th className="px-4 py-3">Token</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3 text-right">Price</th>
                <th className="px-4 py-3 text-right">Value</th>
                <th className="px-4 py-3 text-right">Max LTV</th>
                <th className="px-4 py-3 text-right">You can borrow</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ t, held, value, canBorrow }) => {
                const isSel = active?.t.mint === t.mint;
                return (
                  <tr
                    key={t.mint}
                    onClick={() => held > 0 && t.listable && setSelected(t.mint)}
                    className={`border-t border-line ${held > 0 && t.listable ? "cursor-pointer hover:bg-platinum" : ""} ${isSel ? "bg-violet-50 hover:bg-violet-50" : ""}`}
                  >
                    <td className="px-4 py-3 font-semibold">
                      {t.symbol}
                      {!t.listable && <span className="ml-2 text-[12px] font-normal text-paragraph">not listable</span>}
                    </td>
                    <td className="px-4 py-2">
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
                        className="num h-9 w-36 rounded-lg border border-input px-3 placeholder:text-placeholder"
                      />
                    </td>
                    <td className="num px-4 py-3 text-right">{price(t.price)}</td>
                    <td className="num px-4 py-3 text-right">{held > 0 ? usd(value) : "–"}</td>
                    <td className="num px-4 py-3 text-right">{t.listable ? pct(t.ltv) : "–"}</td>
                    <td className="num px-4 py-3 text-right font-semibold">{held > 0 && t.listable ? usd(canBorrow) : "–"}</td>
                  </tr>
                );
              })}
            </tbody>
            {total > 0 && (
              <tfoot>
                <tr className="border-t border-line bg-muted font-semibold">
                  <td className="px-4 py-3" colSpan={3}>
                    Total
                  </td>
                  <td className="num px-4 py-3 text-right">{usd(total)}</td>
                  <td />
                  <td className="num px-4 py-3 text-right">{usd(totalBorrow)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>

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
        <p className="rounded-2xl border border-dashed border-input px-6 py-8 text-[14px] text-paragraph">
          Enter an amount for a listable token, or check a wallet, to plan a loan.
        </p>
      )}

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
    <section aria-labelledby="plan" className="shadow-card rounded-2xl bg-white p-6 md:p-8">
      <h2 id="plan" className="text-[20px] font-semibold">
        Borrow against {amount(held)} {t.symbol}
      </h2>
      <p className="mt-1 text-[14px] text-paragraph">
        Worth {usd(value)} at {price(t.price)}. Max LTV {pct(t.ltv)}, liquidation at {pct(t.threshold)}.
      </p>

      <div className="mt-8 grid gap-10 md:grid-cols-2">
        <div className="space-y-8">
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
            className="h-11 rounded-xl border border-violet-500 px-5 text-[14px] font-semibold text-violet-600 hover:bg-violet-50 disabled:opacity-40"
          >
            Open paper loan
          </button>
        </div>

        <dl className="grid grid-cols-2 content-start gap-x-6 gap-y-6">
          <div>
            <dt className="text-[12px] font-semibold text-paragraph">Liquidation price</dt>
            <dd className="mt-1 text-[28px] leading-9 font-semibold">{borrow > 0 ? price(liqPrice) : "–"}</dd>
            <dd className="text-[12px] text-paragraph">{borrow > 0 ? `${pct(toLiq)} below today` : "Nothing borrowed"}</dd>
          </div>
          <div>
            <dt className="text-[12px] font-semibold text-paragraph">After a {pct(fall, 0)} fall</dt>
            <dd className="mt-2">
              <Status status={status} />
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
        <span className="num text-[14px]">{p.display}</span>
      </div>
      <input
        id={id}
        type="range"
        min={p.min}
        max={p.max}
        step={p.step}
        value={p.value}
        onChange={(e) => p.onChange(Number(e.target.value))}
        className="mt-3 w-full"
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
      <div className="overflow-x-auto rounded-2xl border border-line bg-white">
        <table className="w-full text-[14px]">
          <thead>
            <tr className="bg-head text-left text-[12px] font-semibold text-white">
              <th className="px-4 py-3">Collateral</th>
              <th className="px-4 py-3 text-right">Borrowed</th>
              <th className="px-4 py-3 text-right">Opened at</th>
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
                  <td className="num px-4 py-3 text-right">{price(l.entryPrice)}</td>
                  <td className="num px-4 py-3 text-right">{price(now)}</td>
                  <td className="num px-4 py-3 text-right">{price(liq)}</td>
                  <td className="px-4 py-3">
                    <Status status={statusOf(l.debt, l.tokens * now, l.threshold)} />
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
