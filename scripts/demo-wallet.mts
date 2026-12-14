/**
 * Fund a demo wallet on the local validator from scripts/localnet.sh, so My Bag has holdings
 * to read: native SOL by airdrop, the other starting tokens by minting the stand-in mints
 * (their mint authority is your CLI wallet there). Prints the address for DEMO_WALLET.
 *
 *   npx tsx scripts/demo-wallet.mts [keypair-path]
 *
 * Local only: on Surfpool or mainnet the real mints cannot be minted.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";
import { ASSETS } from "../apps/worker/src/assets.ts";

const RPC = process.env.RPC_URL ?? "http://127.0.0.1:8899";
const HOLDINGS: Record<string, number> = {
  SOL: 40, WIF: 3_500, JUP: 9_000, BOME: 1_200_000, POPCAT: 4_000,
  // Vanna collateral and long tail, including a trending token the model should refuse.
  JitoSOL: 5, NVDAx: 4, BONK: 50_000_000, PENGU: 60_000, Fartcoin: 1_500, Punch: 200_000,
};

const load = (path: string) => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(path, "utf8"))));

const walletPath = process.argv[2] ?? join(homedir(), ".config/solana/riskdesk-demo.json");
if (!existsSync(walletPath)) {
  mkdirSync(dirname(walletPath), { recursive: true });
  writeFileSync(walletPath, JSON.stringify([...Keypair.generate().secretKey]), { mode: 0o600 });
}
const demo = load(walletPath);
const authority = load(join(homedir(), ".config/solana/id.json"));
const conn = new Connection(RPC, "confirmed");

const fund = async (to: Keypair, sol: number) =>
  conn.confirmTransaction(await conn.requestAirdrop(to.publicKey, sol * LAMPORTS_PER_SOL), "confirmed");
await fund(authority, 10);
await fund(demo, HOLDINGS.SOL!);

for (const a of ASSETS) {
  const amount = HOLDINGS[a.symbol];
  if (!amount || a.symbol === "SOL") continue;
  const mint = new PublicKey(a.mint);
  const ata = await getOrCreateAssociatedTokenAccount(conn, authority, mint, demo.publicKey);
  await mintTo(conn, authority, mint, ata.address, authority, BigInt(amount) * 10n ** BigInt(a.decimals));
  console.log(`  ${a.symbol.padEnd(6)} ${amount.toLocaleString("en-US")}`);
}
console.log(`  SOL    ${HOLDINGS.SOL} (native)`);
console.log(`DEMO_WALLET=${demo.publicKey.toBase58()}`);
