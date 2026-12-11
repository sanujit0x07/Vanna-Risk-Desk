import { ASSETS } from "./assets.js";
import { computeAllParams } from "./jobs/computeParams.js";
import { runReplays } from "./jobs/runReplay.js";
import { cg as makeCg, db, publisherEnv } from "./env.js";
import { publishAll } from "./jobs/publishParams.js";
import { discoverPools } from "./jobs/discoverPools.js";
import { refreshReserves } from "./jobs/refreshReserves.js";
import { seedAssets } from "./jobs/seedAssets.js";
import { syncCandles } from "./jobs/syncCandles.js";
import { syncTokenInfo } from "./jobs/syncTokenInfo.js";

const cg = makeCg();
const mints = ASSETS.filter((a) => a.kind !== "stable").map((a) => a.mint);

async function step<T>(job: string, fn: () => Promise<T>): Promise<T | undefined> {
  const t = Date.now();
  try {
    const out = await fn();
    console.log(`[${job}] ok in ${((Date.now() - t) / 1000).toFixed(1)}s`, typeof out === "number" ? out : "");
    const detail = out && typeof out === "object" ? `${Object.keys(out).length} mints` : String(out ?? "");
    await db.query(`INSERT INTO job_runs (job, ok, detail) VALUES ($1, true, $2)`, [job, detail]);
    return out;
  } catch (e) {
    console.error(`[${job}] failed:`, (e as Error).message);
    await db.query(`INSERT INTO job_runs (job, ok, detail) VALUES ($1, false, $2)`, [job, (e as Error).message]);
    return undefined;
  }
}

async function backfill() {
  await step("seed", () => seedAssets(db));
  const picked = await step("discover", () => discoverPools(db, cg, mints));
  if (picked) {
    for (const a of ASSETS) {
      const ps = picked[a.mint];
      if (ps) console.log(`  ${a.symbol.padEnd(6)} ${ps.map((p) => `${p.dex}:${p.address.slice(0, 6)} $${Math.round(p.reserveUsd).toLocaleString()}`).join("  ")}`);
    }
  }
  await step("info", () => syncTokenInfo(db, cg, mints));
  await step("reserves", () => refreshReserves(db, cg));
  await step("candles:hour", () => syncCandles(db, cg, "hour", true));
  await step("candles:day", () => syncCandles(db, cg, "day", true));
}

/** Run the risk model for every mint, store snapshots, print a table. */
async function params() {
  const out = await step("params", () => computeAllParams(db, mints));
  if (!out) return;
  const pct = (b: number) => `${(b / 100).toFixed(1)}%`.padStart(6);
  for (const a of ASSETS) {
    const r = out[a.mint];
    if (!r) continue;
    const p = r.params;
    const cap = `$${Math.round(r.metrics.supplyCapUsd).toLocaleString("en-US")}`;
    console.log(
      `  ${a.symbol.padEnd(6)} ${p.listable ? "listable" : "BLOCKED "}  LTV ${pct(p.ltvBps)}  LT ${pct(p.liqThresholdBps)}  bonus ${pct(p.liqBonusBps)}  cap ${cap.padStart(13)}  D99 ${(r.metrics.drop99Liq * 100).toFixed(1)}%  ${r.inputsHash.slice(0, 10)}`,
    );
    for (const why of r.reasons) console.log(`           - ${why}`);
  }
}

/** Replay the flat 75% rule and Risk Desk over stored history, store the runs, print a table. */
async function replays() {
  const out = await step("replay", () => runReplays(db, mints));
  if (!out) return;
  const usd = (x: number) => `$${Math.round(x).toLocaleString("en-US")}`.padStart(14);
  const rate = (x: number) => `${(x * 100).toFixed(2)}%`.padStart(7);
  console.log(`  ${"".padEnd(6)} ${"lent, flat 75%".padStart(14)} ${"bad debt".padStart(14)} ${"rate".padStart(7)} | ${"lent, Risk Desk".padStart(14)} ${"bad debt".padStart(14)} ${"rate".padStart(7)}`);
  for (const a of ASSETS) {
    const r = out[a.mint];
    if (!r) continue;
    const n = r.naive;
    const d = r.riskDesk;
    console.log(
      `  ${a.symbol.padEnd(6)} ${usd(n.originatedUsd)} ${usd(n.badDebtUsd)} ${rate(n.badDebtRate)} | ${usd(d.originatedUsd)} ${usd(d.badDebtUsd)} ${rate(d.badDebtRate)}   ${r.hours}h, ${r.depthFromHistory}h stored depth`,
    );
  }
}

/** Send the latest snapshots to the risk_registry program, when RPC_URL and PUBLISHER_KEYPAIR are set. */
async function publish() {
  const env = publisherEnv();
  if (!env) {
    console.log("[publish] skipped: set RPC_URL and PUBLISHER_KEYPAIR to publish onchain");
    return;
  }
  const out = await step("publish", () => publishAll(db, env.rpcUrl, env.publisher, mints));
  for (const r of out ?? []) {
    const sym = ASSETS.find((a) => a.mint === r.mint)?.symbol ?? r.mint;
    console.log(`  ${sym.padEnd(6)} ${r.action.padEnd(9)} ${r.reason}${r.signature ? `  ${r.signature.slice(0, 16)}…` : ""}`);
  }
}

async function hourly() {
  await step("reserves", () => refreshReserves(db, cg));
  await step("candles:hour", () => syncCandles(db, cg, "hour"));
  await params();
  await publish();
}

async function daily() {
  await step("discover", () => discoverPools(db, cg, mints));
  await step("info", () => syncTokenInfo(db, cg, mints));
  await step("candles:day", () => syncCandles(db, cg, "day"));
  await replays();
}

const cmd = process.argv[2];
if (cmd === "backfill") {
  await backfill();
  await params();
  await db.end();
} else if (cmd === "publish") {
  await publish();
  await db.end();
} else if (cmd === "replay") {
  await replays();
  await db.end();
} else if (cmd === "params") {
  await params();
  await db.end();
} else if (cmd === "run") {
  await backfill();
  await params();
  await publish();
  let lastDay = new Date().getUTCDate();
  setInterval(async () => {
    await hourly();
    const d = new Date().getUTCDate();
    if (d !== lastDay) {
      lastDay = d;
      await daily();
    }
  }, 3_600_000);
  console.log("worker running: hourly reserves + candles + params + publish, daily pools + token info + replay");
} else {
  console.log("usage: tsx src/cli.ts <backfill|params|publish|replay|run>");
  process.exit(1);
}
