"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { ReplaySeries } from "@/lib/data";
import { day, pct, price, usd } from "@/lib/format";

// Series colors, checked with the dataviz palette validator (light surface). Text never wears them.
const FLAT = "#FC5457";
const RD = "#703AE6";
const PRICE = "var(--rd-paragraph)";
const GRID = "var(--rd-line)";
const AXIS_TEXT = "var(--rd-paragraph)";

const H = 132;
const M = { top: 10, right: 92, bottom: 6, left: 64 };

interface Line {
  name: string;
  color: string;
  values: number[];
  /** Direct label at the line's right end. */
  label?: string;
}

interface Panel {
  title: string;
  lines: Line[];
  tick: (v: number) => string;
  /** Force the y range to include this value (zero for dollar amounts). */
  floor?: number;
}

/** Small multiples sharing one time axis, with one crosshair across all of them. */
export function ReplayCharts({ symbol, series }: { symbol: string; series: ReplaySeries }) {
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.floor(e!.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const panels: Panel[] = useMemo(
    () => [
      { title: `${symbol} price`, lines: [{ name: "Price", color: PRICE, values: series.price }], tick: tickPrice },
      {
        title: "Max LTV",
        lines: [
          { name: "Flat 75%", color: FLAT, values: series.ts.map(() => 0.75), label: "Flat 75%" },
          { name: "Risk Desk", color: RD, values: series.ltvBps.map((b) => b / 10_000), label: "Risk Desk" },
        ],
        tick: (v) => pct(v, 0),
        floor: 0,
      },
      {
        title: "Open loans",
        lines: [
          { name: "Flat 75%", color: FLAT, values: series.flatOpen, label: "Flat 75%" },
          { name: "Risk Desk", color: RD, values: series.rdOpen, label: "Risk Desk" },
        ],
        tick: (v) => usd(v, { compact: true }),
        floor: 0,
      },
      {
        title: "Bad debt, running total",
        lines: [
          { name: "Flat 75%", color: FLAT, values: series.flatBad, label: "Flat 75%" },
          { name: "Risk Desk", color: RD, values: series.rdBad, label: "Risk Desk" },
        ],
        tick: (v) => usd(v, { compact: true }),
        floor: 0,
      },
    ],
    [series, symbol],
  );

  const n = series.ts.length;
  const plotW = Math.max(0, width - M.left - M.right);
  const x = (i: number) => M.left + (n <= 1 ? 0 : (i / (n - 1)) * plotW);
  const months = useMemo(() => monthStarts(series.ts), [series.ts]);

  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - r.left - M.left) / plotW) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };
  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 24 : 1;
    if (e.key === "ArrowRight") setHover((h) => Math.min(n - 1, (h ?? -1) + step));
    else if (e.key === "ArrowLeft") setHover((h) => Math.max(0, (h ?? n) - step));
    else if (e.key === "Escape") setHover(null);
    else return;
    e.preventDefault();
  };

  return (
    <div className="mt-6 rounded-2xl border border-line bg-surface p-5 md:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <ul className="flex gap-5 text-[14px]" aria-label="Legend">
          <li className="flex items-center gap-2">
            <span aria-hidden className="inline-block h-[2px] w-5 rounded-full" style={{ background: FLAT }} />
            Flat 75% lender
          </li>
          <li className="flex items-center gap-2">
            <span aria-hidden className="inline-block h-[2px] w-5 rounded-full" style={{ background: RD }} />
            Risk Desk lender
          </li>
        </ul>
        <button
          type="button"
          onClick={() => setTable((t) => !t)}
          className="h-9 rounded-lg border border-input px-4 text-[14px] font-semibold hover:border-violet-500"
          aria-pressed={table}
        >
          {table ? "Show charts" : "Show table"}
        </button>
      </div>

      {table ? (
        <MonthlyTable series={series} />
      ) : (
        <div
          ref={box}
          tabIndex={0}
          onKeyDown={keys}
          onBlur={() => setHover(null)}
          aria-label="Replay charts. Use the left and right arrow keys to read values hour by hour."
          className="relative rounded-lg focus-visible:outline-offset-4"
        >
          {width > 0 &&
            panels.map((p, k) => (
              <PanelChart
                key={p.title}
                panel={p}
                width={width}
                x={x}
                n={n}
                hover={hover}
                months={k === panels.length - 1 ? months : null}
                ts={series.ts}
                onMove={pick}
                onLeave={() => setHover(null)}
              />
            ))}
          {hover !== null && width > 0 && <Tooltip series={series} i={hover} left={x(hover)} width={width} />}
        </div>
      )}
    </div>
  );
}

function PanelChart(props: {
  panel: Panel;
  width: number;
  x: (i: number) => number;
  n: number;
  hover: number | null;
  months: { i: number; ts: number }[] | null;
  ts: number[];
  onMove: (e: PointerEvent<SVGSVGElement>) => void;
  onLeave: () => void;
}) {
  const { panel, width, x, hover, months } = props;
  const all = panel.lines.flatMap((l) => l.values);
  let lo = Math.min(...all, panel.floor ?? Infinity);
  let hi = Math.max(...all);
  if (hi === lo) hi = lo + (lo === 0 ? 1 : Math.abs(lo) * 0.1);
  const ticks = niceTicks(lo, hi, 3);
  lo = Math.min(lo, ticks[0]!);
  hi = Math.max(hi, ticks.at(-1)!);
  const axisH = months ? 22 : 0;
  const innerH = H - M.top - M.bottom;
  const y = (v: number) => M.top + innerH - ((v - lo) / (hi - lo)) * innerH;

  // Direct labels at the right ends, nudged apart when they would overlap.
  const ends = panel.lines
    .filter((l) => l.label)
    .map((l) => ({ l, y: y(l.values.at(-1)!) }))
    .sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) if (ends[i]!.y - ends[i - 1]!.y < 14) ends[i]!.y = ends[i - 1]!.y + 14;

  return (
    <figure className="m-0 mt-5 first:mt-0">
      <figcaption className="text-[12px] font-semibold text-paragraph">{panel.title}</figcaption>
      <svg
        width={width}
        height={H + axisH}
        className="block touch-none select-none"
        onPointerMove={props.onMove}
        onPointerDown={props.onMove}
        onPointerLeave={props.onLeave}
        aria-hidden
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={M.left} x2={width - M.right} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth={1} />
            <text x={M.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill={AXIS_TEXT} className="num">
              {panel.tick(t)}
            </text>
          </g>
        ))}
        {panel.lines.map((l) => (
          <path
            key={l.name}
            d={l.values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("")}
            fill="none"
            stroke={l.color}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ))}
        {ends.map(({ l, y: ly }) => (
          <text key={l.name} x={width - M.right + 8} y={ly} dy="0.32em" fontSize={12} fill="var(--rd-ink)">
            {l.label}
          </text>
        ))}
        {hover !== null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={M.top} y2={H - M.bottom} stroke="var(--rd-ink)" strokeWidth={1} />
            {panel.lines.map((l) => (
              <circle key={l.name} cx={x(hover)} cy={y(l.values[hover]!)} r={4} fill={l.color} stroke="var(--rd-surface)" strokeWidth={2} />
            ))}
          </g>
        )}
        {months && (
          <g>
            <line x1={M.left} x2={width - M.right} y1={H - M.bottom} y2={H - M.bottom} stroke={GRID} />
            {months
              .filter((_, k) => k % Math.max(1, Math.ceil(months.length / Math.max(1, Math.floor((width - M.left - M.right) / 64)))) === 0)
              .map((m) => (
                <text key={m.ts} x={x(m.i)} y={H + 12} textAnchor="middle" fontSize={11} fill={AXIS_TEXT}>
                  {new Date(m.ts * 1000).toLocaleDateString("en-GB", { timeZone: "UTC", month: "short", year: "2-digit" })}
                </text>
              ))}
          </g>
        )}
      </svg>
    </figure>
  );
}

function Tooltip({ series, i, left, width }: { series: ReplaySeries; i: number; left: number; width: number }) {
  const W = 248;
  const flip = left + 16 + W > width;
  const rows: [string, string, string | null][] = [
    ["Price", price(series.price[i]!), null],
    ["Max LTV, Risk Desk", pct(series.ltvBps[i]! / 10_000), RD],
    ["Open loans, flat", usd(series.flatOpen[i]!), FLAT],
    ["Open loans, Risk Desk", usd(series.rdOpen[i]!), RD],
    ["Bad debt, flat", usd(series.flatBad[i]!), FLAT],
    ["Bad debt, Risk Desk", usd(series.rdBad[i]!), RD],
  ];
  return (
    <div
      role="status"
      className="pointer-events-none absolute top-6 z-10 rounded-xl border border-line bg-surface p-3 text-[12px] shadow-card"
      style={{ width: W, left: flip ? left - 16 - W : left + 16 }}
    >
      <div className="mb-2 font-semibold">
        {new Date(series.ts[i]! * 1000).toLocaleString("en-GB", {
          timeZone: "UTC",
          day: "numeric",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        })}{" "}
        UTC
      </div>
      <dl className="space-y-1">
        {rows.map(([k, v, c]) => (
          <div key={k} className="flex items-center justify-between gap-3">
            <dt className="flex items-center gap-2 text-paragraph">
              {c && <span aria-hidden className="inline-block size-2 rounded-full" style={{ background: c }} />}
              {k}
            </dt>
            <dd className="num text-ink">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** The charts as a table: the last hour of each month. */
function MonthlyTable({ series }: { series: ReplaySeries }) {
  const idx: number[] = [];
  for (let i = 0; i < series.ts.length; i++) {
    const next = series.ts[i + 1];
    if (next === undefined || monthKey(next) !== monthKey(series.ts[i]!)) idx.push(i);
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[14px]">
        <thead>
          <tr className="bg-head text-left text-[12px] font-semibold whitespace-nowrap text-white">
            <th className="px-3 py-2">Month end</th>
            <th className="px-3 py-2 text-right">Price</th>
            <th className="px-3 py-2 text-right">Risk Desk max LTV</th>
            <th className="px-3 py-2 text-right">Open loans, flat</th>
            <th className="px-3 py-2 text-right">Open loans, Risk Desk</th>
            <th className="px-3 py-2 text-right">Bad debt, flat</th>
            <th className="px-3 py-2 text-right">Bad debt, Risk Desk</th>
          </tr>
        </thead>
        <tbody>
          {idx.map((i) => (
            <tr key={i} className="num border-t border-line text-right whitespace-nowrap">
              <td className="px-3 py-2 text-left font-sans">{day(series.ts[i]!)}</td>
              <td className="px-3 py-2">{price(series.price[i]!)}</td>
              <td className="px-3 py-2">{pct(series.ltvBps[i]! / 10_000)}</td>
              <td className="px-3 py-2">{usd(series.flatOpen[i]!)}</td>
              <td className="px-3 py-2">{usd(series.rdOpen[i]!)}</td>
              <td className="px-3 py-2">{usd(series.flatBad[i]!)}</td>
              <td className="px-3 py-2">{usd(series.rdBad[i]!)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const monthKey = (ts: number) => {
  const d = new Date(ts * 1000);
  return d.getUTCFullYear() * 12 + d.getUTCMonth();
};

function monthStarts(ts: number[]) {
  const out: { i: number; ts: number }[] = [];
  for (let i = 1; i < ts.length; i++) {
    if (monthKey(ts[i]!) !== monthKey(ts[i - 1]!)) {
      const d = new Date(ts[i]! * 1000);
      out.push({ i, ts: Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / 1000 });
    }
  }
  return out;
}

/** About `count` round tick values covering [lo, hi]. */
function niceTicks(lo: number, hi: number, count: number) {
  const raw = (hi - lo) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  const start = Math.floor(lo / step) * step;
  const out: number[] = [];
  for (let v = start; v <= hi + step * 1e-9; v += step) out.push(Number(v.toPrecision(12)));
  if (out.at(-1)! < hi) out.push(Number((out.at(-1)! + step).toPrecision(12)));
  return out;
}

function tickPrice(v: number) {
  if (v === 0) return "$0";
  if (v >= 1000) return usd(v, { compact: true });
  if (v >= 1) return `$${Number(v.toPrecision(3))}`;
  return `$${Number(v.toPrecision(2))}`;
}
