import type pg from "pg";
import { Connection, type Keypair, PublicKey, sendAndConfirmTransaction, Transaction } from "@solana/web3.js";
import type { RiskParams } from "@riskdesk/engine";
import { decodeRiskParams, paramsPda, sameNumbers, toParamsInput, upsertParamsIx } from "@riskdesk/registry";

/** Publish anyway after this long, so lenders' freshness checks keep passing when nothing moves. */
export const HEARTBEAT_SECS = 6 * 3600;

export interface PublishResult {
  mint: string;
  action: "published" | "unchanged" | "failed";
  reason: string;
  signature?: string;
}

/**
 * Send each mint's latest snapshot to the registry when its numbers differ from what is
 * onchain, or when the onchain set is older than HEARTBEAT_SECS. Never sends a set older
 * than the stored one (the program would refuse it anyway).
 */
export async function publishAll(db: pg.Pool, rpcUrl: string, publisher: Keypair, mints: string[]): Promise<PublishResult[]> {
  const conn = new Connection(rpcUrl, "confirmed");
  const out: PublishResult[] = [];
  // Without fees every send fails as a bare "Simulation failed", so say the real reason once.
  if ((await conn.getBalance(publisher.publicKey)) === 0) {
    throw new Error(`publisher ${publisher.publicKey.toBase58()} has no SOL on ${rpcUrl} to pay fees`);
  }
  for (const mint of mints) {
    const { rows } = await db.query<{ id: string; ts: Date; model_version: string; params: RiskParams; inputs_hash: string }>(
      `SELECT id, ts, model_version, params, inputs_hash FROM snapshots WHERE mint = $1 ORDER BY ts DESC, id DESC LIMIT 1`,
      [mint],
    );
    const snap = rows[0];
    if (!snap) {
      out.push({ mint, action: "unchanged", reason: "no snapshot yet" });
      continue;
    }
    const asOf = Math.floor(snap.ts.getTime() / 1000);
    const input = toParamsInput(snap.params, snap.inputs_hash, snap.model_version, asOf);
    const mintKey = new PublicKey(mint);

    try {
      const info = await conn.getAccountInfo(paramsPda(mintKey));
      if (info) {
        const onchain = decodeRiskParams(info.data);
        if (asOf <= onchain.asOf) {
          out.push({ mint, action: "unchanged", reason: "onchain set is as new" });
          continue;
        }
        const age = Math.floor(Date.now() / 1000) - onchain.asOf;
        if (sameNumbers(onchain, input) && age < HEARTBEAT_SECS) {
          out.push({ mint, action: "unchanged", reason: `same numbers, ${Math.round(age / 60)} min old` });
          continue;
        }
      }

      const signature = await sendAndConfirmTransaction(conn, new Transaction().add(upsertParamsIx(publisher.publicKey, mintKey, input)), [publisher]);
      const tx = await conn.getTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
      await db.query(
        `INSERT INTO publications (mint, snapshot_id, cluster, signature, slot, params, inputs_hash)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          mint,
          snap.id,
          rpcUrl,
          signature,
          tx?.slot ?? null,
          { ...input, supplyCap: input.supplyCap.toString(), inputsHash: undefined },
          snap.inputs_hash,
        ],
      );
      out.push({ mint, action: "published", reason: info ? "numbers changed or heartbeat" : "first publish", signature });
    } catch (e) {
      const err = e as { message?: string; logs?: string[]; transactionLogs?: string[] };
      const code = [...(err.logs ?? err.transactionLogs ?? [])].join(" ").match(/Error Code: (\w+)/)?.[1];
      out.push({ mint, action: "failed", reason: code ?? (err.message ?? String(e)).split("\n")[0]! });
    }
  }
  return out;
}
