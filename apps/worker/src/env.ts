import { fileURLToPath } from "node:url";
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

export const cg = () =>
  new CoinGecko({ apiKey: need("CG_KEY"), perMinute: Number(process.env.CG_RPM ?? 250) });
