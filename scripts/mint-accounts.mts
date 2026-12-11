/**
 * Write stand-in SPL mint accounts, at the real mint addresses of the starting tokens, for
 * solana-test-validator's --account flag. Only for a plain local validator, which has no
 * mainnet state; Surfpool forks mainnet and serves the real mints.
 *
 *   npx tsx scripts/mint-accounts.mts <out-dir> [mint-authority]
 *
 * With a mint authority (localnet.sh passes your CLI wallet), you can mint demo balances
 * with `spl-token mint`. Local only: the real mints have no such authority.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { PublicKey } from "@solana/web3.js";
import { ASSETS } from "../apps/worker/src/assets.ts";

const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const MINT_SIZE = 82;
const RENT_EXEMPT_LAMPORTS = 1_461_600; // for 82 bytes

const dir = process.argv[2] ?? "test-ledger-accounts";
const authority = process.argv[3] ? new PublicKey(process.argv[3]) : null;
mkdirSync(dir, { recursive: true });
for (const a of ASSETS) {
  // SPL Mint layout: mint_authority COption<Pubkey> (36), supply u64, decimals u8,
  // is_initialized bool, freeze_authority COption<Pubkey> (36). No freeze authority.
  const data = Buffer.alloc(MINT_SIZE);
  if (authority) {
    data.writeUInt32LE(1, 0);
    authority.toBuffer().copy(data, 4);
  }
  data.writeUInt8(a.decimals, 44);
  data.writeUInt8(1, 45);
  const account = {
    pubkey: a.mint,
    account: {
      lamports: RENT_EXEMPT_LAMPORTS,
      data: [data.toString("base64"), "base64"],
      owner: TOKEN_PROGRAM,
      executable: false,
      rentEpoch: 0,
      space: MINT_SIZE,
    },
  };
  writeFileSync(`${dir}/${a.symbol}.json`, JSON.stringify(account));
}
console.log(`wrote ${ASSETS.length} stand-in mints to ${dir}`);
