import { ASSETS } from "./assets.js";
import { cg as makeCg, db } from "./env.js";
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
    await db.query(`INSERT INTO job_runs (job, ok, detail) VALUES ($1, true, $2)`, [job, String(out ?? "")]);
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
  await step("candles:hour", () => syncCandles(db, cg, "hour"));
  await step("candles:day", () => syncCandles(db, cg, "day"));
}

async function hourly() {
  await step("reserves", () => refreshReserves(db, cg));
  await step("candles:hour", () => syncCandles(db, cg, "hour"));
}

async function daily() {
  await step("discover", () => discoverPools(db, cg, mints));
  await step("info", () => syncTokenInfo(db, cg, mints));
  await step("candles:day", () => syncCandles(db, cg, "day"));
}

const cmd = process.argv[2];
if (cmd === "backfill") {
  await backfill();
  await db.end();
} else if (cmd === "run") {
  await backfill();
  let lastDay = new Date().getUTCDate();
  setInterval(async () => {
    await hourly();
    const d = new Date().getUTCDate();
    if (d !== lastDay) {
      lastDay = d;
      await daily();
    }
  }, 3_600_000);
  console.log("worker running: hourly reserves + candles, daily pools + token info");
} else {
  console.log("usage: tsx src/cli.ts <backfill|run>");
  process.exit(1);
}
