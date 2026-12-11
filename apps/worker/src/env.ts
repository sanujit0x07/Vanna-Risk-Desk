import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { Keypair } from "@solana/web3.js";
import dotenv from "dotenv";
import pg from "pg";
import { CoinGecko } from "@riskdesk/cg";

// .env lives at the repo root, whichever folder the worker is started from.
dotenv.config({ path: fileURLToPath(new URL("../../../.env", import.meta.url)) });

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} missing: copy .env.example to .env and fill it in`);
  return v;
}

export const db = new pg.Pool({ connectionString: need("DATABASE_URL"), max: 5 });

/** Solana RPC (Surfpool or a local validator: http://127.0.0.1:8899) and the publisher key file. */
export function publisherEnv() {
  const rpcUrl = process.env.RPC_URL;
  const keyPath = process.env.PUBLISHER_KEYPAIR;
  if (!rpcUrl || !keyPath) return null;
  const path = keyPath.replace(/^~(?=\/)/, homedir());
  const secret = Uint8Array.from(JSON.parse(readFileSync(path, "utf8")) as number[]);
  return { rpcUrl, publisher: Keypair.fromSecretKey(secret) };
}

export const cg = () =>
  new CoinGecko({ apiKey: need("CG_KEY"), perMinute: Number(process.env.CG_RPM ?? 250) });
