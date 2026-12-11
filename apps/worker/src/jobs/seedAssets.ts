import type pg from "pg";
import { ASSETS } from "../assets.js";

export async function seedAssets(db: pg.Pool) {
  for (const a of ASSETS) {
    await db.query(
      `INSERT INTO assets (mint, symbol, decimals, kind) VALUES ($1,$2,$3,$4)
       ON CONFLICT (mint) DO UPDATE SET symbol = $2, decimals = $3, kind = $4`,
      [a.mint, a.symbol, a.decimals, a.kind],
    );
  }
  return ASSETS.length;
}
