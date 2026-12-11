import "server-only";
import { Connection, PublicKey } from "@solana/web3.js";
import { windowDrawdowns, type Metrics, type RiskParams } from "@riskdesk/engine";
import { decodeRiskParams, paramsPda } from "@riskdesk/registry";
import { db, rpcUrl } from "./db";

export interface Token {
  mint: string;
  symbol: string;
  decimals: number;
  params: RiskParams;
  metrics: Metrics;
  reasons: string[];
  asOf: number;
  inputsHash: string;
  modelVersion: string;
  published: { signature: string; ts: number; cluster: string } | null;
}

/** Latest snapshot per non-stable mint, with its latest publication. */
export async function getTokens(): Promise<Token[]> {
  const { rows } = await db.query<{
    mint: string;
    symbol: string;
    decimals: number;
    ts: Date;
    params: RiskParams & { metrics: Metrics; reasons: string[] };
    inputs_hash: string;
    model_version: string;
    signature: string | null;
    pub_ts: Date | null;
    cluster: string | null;
  }>(
    `SELECT a.mint, a.symbol, a.decimals, s.ts, s.params, s.inputs_hash, s.model_version,
            p.signature, p.ts AS pub_ts, p.cluster
       FROM assets a
       JOIN LATERAL (SELECT * FROM snapshots s WHERE s.mint = a.mint ORDER BY ts DESC, id DESC LIMIT 1) s ON true
       LEFT JOIN LATERAL (SELECT * FROM publications p WHERE p.mint = a.mint ORDER BY id DESC LIMIT 1) p ON true
      WHERE a.kind <> 'stable'
      ORDER BY (s.params->'metrics'->>'depthUsd')::numeric DESC`,
  );
  return rows.map((r) => {
    const { metrics, reasons, ...params } = r.params;
    return {
      mint: r.mint,
      symbol: r.symbol,
      decimals: r.decimals,
      params,
      metrics,
      reasons,
      asOf: Math.floor(r.ts.getTime() / 1000),
      inputsHash: r.inputs_hash,
      modelVersion: r.model_version,
      published: r.signature ? { signature: r.signature, ts: Math.floor(r.pub_ts!.getTime() / 1000), cluster: r.cluster! } : null,
    };
  });
}

export interface Onchain {
  ltvBps: number;
  liqThresholdBps: number;
  liqBonusBps: number;
  supplyCap: string;
  listable: boolean;
  asOf: number;
  sequence: number;
  inputsHash: string;
}

/** What the registry holds for each mint, or null when the RPC can't be reached. */
export async function getOnchain(mints: string[]): Promise<Record<string, Onchain | null> | null> {
  try {
    const conn = new Connection(rpcUrl(), "confirmed");
    const infos = await conn.getMultipleAccountsInfo(mints.map((m) => paramsPda(new PublicKey(m))));
    return Object.fromEntries(
      mints.map((m, i) => {
        const info = infos[i];
        if (!info) return [m, null];
        const p = decodeRiskParams(info.data);
        return [
          m,
          {
            ltvBps: p.ltvBps,
            liqThresholdBps: p.liqThresholdBps,
            liqBonusBps: p.liqBonusBps,
            supplyCap: p.supplyCap.toString(),
            listable: p.listable,
            asOf: p.asOf,
            sequence: Number(p.sequence),
            inputsHash: Buffer.from(p.inputsHash).toString("hex"),
          },
        ];
      }),
    );
  } catch {
    return null;
  }
}

/**
 * Worst fall within each 24-hour window over the stored history, as 201 quantiles
 * (0%, 0.5%, … 100%), so the page can say how often a fall this size happened.
 */
export async function getDayDrawdowns(mint: string): Promise<{ quantiles: number[]; days: number } | null> {
  const { rows } = await db.query<{ ts: Date; c: string }>(
    `SELECT c.ts, c.c FROM candles c
      WHERE c.timeframe = 'hour' AND c.pool = (
        SELECT p.address FROM pools p
          LEFT JOIN candles k ON k.pool = p.address AND k.timeframe = 'hour'
         WHERE p.mint = $1 AND p.rank <= 4
         GROUP BY p.address, p.rank ORDER BY count(k.*) DESC, p.rank LIMIT 1)
      ORDER BY c.ts`,
    [mint],
  );
  const closes = rows.map((r) => ({ ts: Math.floor(r.ts.getTime() / 1000), c: Number(r.c) }));
  const dd = windowDrawdowns(closes, 24).sort((a, b) => a - b);
  if (dd.length === 0) return null;
  const quantiles = Array.from({ length: 201 }, (_, i) => dd[Math.min(dd.length - 1, Math.round((i / 200) * (dd.length - 1)))]!);
  return { quantiles, days: (closes.at(-1)!.ts - closes[0]!.ts) / 86_400 };
}

export interface ReplaySeries {
  ts: number[];
  price: number[];
  ltvBps: number[];
  flatBad: number[];
  rdBad: number[];
  flatOpen: number[];
  rdOpen: number[];
}

export interface ReplaySummary {
  originatedUsd: number;
  peakOpenDebtUsd: number;
  liquidations: number;
  badDebtUsd: number;
  badDebtRate: number;
  hoursAtCap: number;
}

export interface Replay {
  mint: string;
  runAt: number;
  hours: number;
  market: Record<string, unknown>;
  flat: ReplaySummary;
  riskDesk: ReplaySummary;
  series: ReplaySeries;
}

/** Latest replay summaries per mint, without the series. */
export async function getReplaySummaries(): Promise<Record<string, { flat: ReplaySummary; riskDesk: ReplaySummary; hours: number }>> {
  const { rows } = await db.query<{ mint: string; summary: { naive: ReplaySummary; riskDesk: ReplaySummary }; hours: number }>(
    `SELECT DISTINCT ON (mint) mint, summary, jsonb_array_length(series->'ts') AS hours
       FROM replay_runs ORDER BY mint, id DESC`,
  );
  return Object.fromEntries(rows.map((r) => [r.mint, { flat: r.summary.naive, riskDesk: r.summary.riskDesk, hours: r.hours }]));
}

/** Latest replay run for a mint, downsampled to about `points` points for drawing. */
export async function getReplay(mint: string, points = 600): Promise<Replay | null> {
  const { rows } = await db.query<{
    ts: Date;
    market: Record<string, unknown>;
    summary: { naive: ReplaySummary; riskDesk: ReplaySummary };
    series: {
      ts: number[];
      price: number[];
      naive: { openDebtUsd: number[]; badDebtUsd: number[] };
      riskDesk: { openDebtUsd: number[]; badDebtUsd: number[]; ltvBps: number[] };
    };
  }>(`SELECT ts, market, summary, series FROM replay_runs WHERE mint = $1 ORDER BY id DESC LIMIT 1`, [mint]);
  const r = rows[0];
  if (!r) return null;
  const s = r.series;
  const n = s.ts.length;
  const step = Math.max(1, Math.ceil(n / points));
  // Take the last hour of each bucket: cumulative bad debt and price both read correctly that way.
  const idx: number[] = [];
  for (let i = step - 1; i < n; i += step) idx.push(i);
  if (idx.at(-1) !== n - 1) idx.push(n - 1);
  const pick = (a: number[]) => idx.map((i) => a[i]!);
  return {
    mint,
    runAt: Math.floor(r.ts.getTime() / 1000),
    hours: n,
    market: r.market,
    flat: r.summary.naive,
    riskDesk: r.summary.riskDesk,
    series: {
      ts: pick(s.ts),
      price: pick(s.price),
      ltvBps: pick(s.riskDesk.ltvBps),
      flatBad: pick(s.naive.badDebtUsd),
      rdBad: pick(s.riskDesk.badDebtUsd),
      flatOpen: pick(s.naive.openDebtUsd),
      rdOpen: pick(s.riskDesk.openDebtUsd),
    },
  };
}

export interface Holding {
  mint: string;
  amount: number;
}

const TOKEN_PROGRAM = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const TOKEN_2022_PROGRAM = new PublicKey("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");
const WSOL = "So11111111111111111111111111111111111111112";

/** Balances of the tracked mints in a wallet. Native SOL counts as SOL. */
export async function getWallet(address: string, mints: string[]): Promise<Holding[]> {
  const owner = new PublicKey(address);
  const conn = new Connection(rpcUrl(), "confirmed");
  const [lamports, classic, t22] = await Promise.all([
    conn.getBalance(owner),
    conn.getParsedTokenAccountsByOwner(owner, { programId: TOKEN_PROGRAM }),
    conn.getParsedTokenAccountsByOwner(owner, { programId: TOKEN_2022_PROGRAM }),
  ]);
  const totals = new Map<string, number>();
  for (const a of [...classic.value, ...t22.value]) {
    const info = (a.account.data as { parsed: { info: { mint: string; tokenAmount: { uiAmount: number | null } } } }).parsed.info;
    if (!mints.includes(info.mint)) continue;
    totals.set(info.mint, (totals.get(info.mint) ?? 0) + (info.tokenAmount.uiAmount ?? 0));
  }
  if (mints.includes(WSOL)) totals.set(WSOL, (totals.get(WSOL) ?? 0) + lamports / 1e9);
  return [...totals].filter(([, amount]) => amount > 0).map(([mint, amount]) => ({ mint, amount }));
}
