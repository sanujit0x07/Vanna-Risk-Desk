/**
 * Write stand-in SPL mint accounts, at the real mint addresses of the starting tokens, for
 * solana-test-validator's --account flag. Only for a plain local validator, which has no
 * mainnet state; Surfpool forks mainnet and serves the real mints.
 *
 *   npx tsx scripts/mint-accounts.mts <out-dir>
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { ASSETS } from "../apps/worker/src/assets.ts";

const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const MINT_SIZE = 82;
const RENT_EXEMPT_LAMPORTS = 1_461_600; // for 82 bytes

const dir = process.argv[2] ?? "test-ledger-accounts";
mkdirSync(dir, { recursive: true });
for (const a of ASSETS) {
  // SPL Mint layout: mint_authority COption<Pubkey> (36), supply u64, decimals u8,
  // is_initialized bool, freeze_authority COption<Pubkey> (36). Authorities left empty.
  const data = Buffer.alloc(MINT_SIZE);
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
