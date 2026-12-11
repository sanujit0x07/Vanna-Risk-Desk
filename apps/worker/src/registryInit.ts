/**
 * One-time setup of the risk_registry config on a cluster: the upgrade authority (your
 * Solana CLI wallet, or SOLANA_WALLET) becomes admin and names the publisher.
 *
 *   npm run registry:init -w @riskdesk/worker -- [publisher pubkey]
 *
 * With no publisher given, the PUBLISHER_KEYPAIR key from .env is used.
 */
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { Connection, Keypair, PublicKey, sendAndConfirmTransaction, Transaction } from "@solana/web3.js";
import { configPda, decodeConfig, initializeIx, PROGRAM_ID, setPublisherIx } from "@riskdesk/registry";
import { publisherEnv } from "./env.js";

const rpcUrl = process.env.RPC_URL ?? "http://127.0.0.1:8899";
const walletPath = (process.env.SOLANA_WALLET ?? "~/.config/solana/id.json").replace(/^~(?=\/)/, homedir());
const admin = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(walletPath, "utf8")) as number[]));
const arg = process.argv[2];
const publisher = arg ? new PublicKey(arg) : publisherEnv()?.publisher.publicKey;
if (!publisher) throw new Error("give a publisher pubkey, or set RPC_URL and PUBLISHER_KEYPAIR in .env");

const conn = new Connection(rpcUrl, "confirmed");
const existing = await conn.getAccountInfo(configPda());
const ix = existing ? setPublisherIx(admin.publicKey, publisher) : initializeIx(admin.publicKey, publisher);
const sig = await sendAndConfirmTransaction(conn, new Transaction().add(ix), [admin]);
const cfg = decodeConfig((await conn.getAccountInfo(configPda()))!.data);
console.log(`${existing ? "publisher updated" : "registry initialized"} on ${rpcUrl}`);
console.log(`  program   ${PROGRAM_ID.toBase58()}`);
console.log(`  admin     ${cfg.admin.toBase58()}`);
console.log(`  publisher ${cfg.publisher.toBase58()}`);
console.log(`  tx        ${sig}`);
