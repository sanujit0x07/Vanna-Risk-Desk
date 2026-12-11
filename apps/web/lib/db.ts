import { existsSync } from "node:fs";
import { resolve } from "node:path";
import dotenv from "dotenv";
import pg from "pg";

// Same .env as the worker, at the repo root. Next runs from apps/web.
const envPath = [resolve(process.cwd(), ".env"), resolve(process.cwd(), "../../.env")].find(existsSync);
if (envPath) dotenv.config({ path: envPath, quiet: true });

const g = globalThis as unknown as { riskdeskDb?: pg.Pool };

/** One pool per server process (dev reloads keep it). */
export const db = (g.riskdeskDb ??= new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5 }));

export const rpcUrl = () => process.env.RPC_URL ?? "http://127.0.0.1:8899";
