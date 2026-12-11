import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { createMint, TOKEN_2022_PROGRAM_ID } from "@solana/spl-token";
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  sendAndConfirmTransaction,
  Transaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import { beforeAll, describe, expect, it } from "vitest";
import {
  checkDepositIx,
  checkLiquidatableIx,
  checkLoanIx,
  configPda,
  decodeConfig,
  decodeRiskParams,
  hashBytes,
  initializeIx,
  paramsPda,
  setPublisherIx,
  upsertParamsIx,
  type ParamsInput,
} from "../src/index.js";

/**
 * Drives the deployed program over RPC. Needs a validator with risk_registry deployed and
 * your CLI wallet as its upgrade authority: `anchor build && scripts/localnet.sh`.
 */
const conn = new Connection(process.env.RPC_URL ?? "http://127.0.0.1:8899", "confirmed");
const walletPath = process.env.SOLANA_WALLET ?? `${homedir()}/.config/solana/id.json`;
const admin = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(walletPath, "utf8"))));
const publisher = Keypair.generate();
const stranger = Keypair.generate();
let mint: PublicKey;
let mint2022: PublicKey;

const send = (ixs: TransactionInstruction | TransactionInstruction[], ...signers: Keypair[]) =>
  sendAndConfirmTransaction(conn, new Transaction().add(...[ixs].flat()), signers);

/** Resolves when the transaction fails with this Anchor error name. */
async function fails(p: Promise<unknown>, error: string) {
  try {
    await p;
  } catch (e) {
    const err = e as { message?: string; logs?: string[]; transactionLogs?: string[] };
    const text = [err.message, ...(err.logs ?? err.transactionLogs ?? [])].join("\n");
    expect(text).toContain(`Error Code: ${error}`);
    return;
  }
  throw new Error(`expected ${error}, but the transaction succeeded`);
}

async function fund(k: Keypair) {
  const sig = await conn.requestAirdrop(k.publicKey, 10 * LAMPORTS_PER_SOL);
  await conn.confirmTransaction(sig, "confirmed");
}

const now = () => Math.floor(Date.now() / 1000) - 5;
const base = (over: Partial<ParamsInput> = {}): ParamsInput => ({
  listable: true,
  ltvBps: 5_000,
  liqThresholdBps: 6_000,
  liqBonusBps: 600,
  supplyCap: 1_000_000n,
  inputsHash: hashBytes("11".repeat(32)),
  modelVersion: "rd-0.1.0",
  asOf: now(),
  ...over,
});

async function readParams(m: PublicKey) {
  const info = await conn.getAccountInfo(paramsPda(m));
  if (!info) throw new Error("no params account");
  return decodeRiskParams(info.data);
}

beforeAll(async () => {
  await Promise.all([fund(admin), fund(publisher), fund(stranger)]);
  mint = await createMint(conn, admin, admin.publicKey, null, 6);
  mint2022 = await createMint(conn, admin, admin.publicKey, null, 9, undefined, undefined, TOKEN_2022_PROGRAM_ID);
});

describe("risk_registry on a validator", () => {
  it("only the upgrade authority can initialize", async () => {
    const exists = await conn.getAccountInfo(configPda());
    if (exists) {
      // Reused ledger: just point the publisher at this run's key.
      await send(setPublisherIx(admin.publicKey, publisher.publicKey), admin);
    } else {
      await fails(send(initializeIx(stranger.publicKey, stranger.publicKey), stranger), "NotUpgradeAuthority");
      await send(initializeIx(admin.publicKey, publisher.publicKey), admin);
    }
    const cfg = decodeConfig((await conn.getAccountInfo(configPda()))!.data);
    expect(cfg.admin.equals(admin.publicKey)).toBe(true);
    expect(cfg.publisher.equals(publisher.publicKey)).toBe(true);
  });

  it("the publisher writes a mint's parameters and they read back", async () => {
    const input = base({ ltvBps: 7_180, liqThresholdBps: 8_290, liqBonusBps: 440, supplyCap: 157_341_403_000_000_000n });
    await send(upsertParamsIx(publisher.publicKey, mint, input), publisher);
    const p = await readParams(mint);
    expect(p.mint.equals(mint)).toBe(true);
    expect(p).toMatchObject({ listable: true, ltvBps: 7_180, liqThresholdBps: 8_290, liqBonusBps: 440, supplyCap: 157_341_403_000_000_000n });
    expect(p).toMatchObject({ modelVersion: "rd-0.1.0", asOf: input.asOf, sequence: 1n });
    expect(Buffer.from(p.inputsHash).toString("hex")).toBe("11".repeat(32));
  });

  it("nobody else can write", async () => {
    await fails(send(upsertParamsIx(stranger.publicKey, mint, base({ asOf: now() + 1 })), stranger), "NotPublisher");
  });

  it("rejects a set that isn't newer than the stored one, takes one that is", async () => {
    const stored = await readParams(mint);
    await fails(send(upsertParamsIx(publisher.publicKey, mint, base({ asOf: stored.asOf })), publisher), "OutOfOrder");
    await send(upsertParamsIx(publisher.publicKey, mint, base({ asOf: stored.asOf + 1 })), publisher);
    expect((await readParams(mint)).sequence).toBe(2n);
  });

  it("rejects sets that are unsafe on their face", async () => {
    const t = (await readParams(mint)).asOf + 10;
    const bad: [Partial<ParamsInput>, string][] = [
      [{ ltvBps: 6_000, liqThresholdBps: 6_000 }, "LtvNotBelowThreshold"],
      [{ liqThresholdBps: 9_600, ltvBps: 5_000 }, "ThresholdTooHigh"],
      [{ liqBonusBps: 3_100 }, "BonusTooHigh"],
      [{ ltvBps: 8_000, liqThresholdBps: 9_400, liqBonusBps: 1_000 }, "BonusUnpayable"],
      [{ listable: false }, "UnlistedMustBeZero"],
      [{ ltvBps: 0 }, "ZeroLtv"],
      [{ asOf: Math.floor(Date.now() / 1000) + 3_600 }, "FromTheFuture"],
    ];
    for (const [over, error] of bad) {
      await fails(send(upsertParamsIx(publisher.publicKey, mint, base({ asOf: t, ...over })), publisher), error);
    }
  });

  it("check_loan, check_deposit and check_liquidatable enforce the stored numbers", async () => {
    // Stored now: LTV 50%, threshold 60%, cap 1,000,000.
    await send(checkLoanIx(mint, 1_000n, 500n, 3_600), stranger);
    await fails(send(checkLoanIx(mint, 1_000n, 501n, 3_600), stranger), "OverMaxLtv");
    await fails(send(checkLoanIx(mint, 1_000n, 100n, 0), stranger), "Stale");

    await send(checkDepositIx(mint, 1_000_000n, 3_600), stranger);
    await fails(send(checkDepositIx(mint, 1_000_001n, 3_600), stranger), "OverSupplyCap");

    await send(checkLiquidatableIx(mint, 1_000n, 600n, 3_600), stranger);
    await fails(send(checkLiquidatableIx(mint, 1_000n, 599n, 3_600), stranger), "Healthy");
  });

  it("delisting stops new loans and deposits but liquidations still work", async () => {
    const t = (await readParams(mint)).asOf + 20;
    await send(upsertParamsIx(publisher.publicKey, mint, base({ asOf: t, listable: false, ltvBps: 0, supplyCap: 0n })), publisher);
    await fails(send(checkLoanIx(mint, 1_000n, 1n, 3_600), stranger), "NotListable");
    await fails(send(checkDepositIx(mint, 1n, 3_600), stranger), "NotListable");
    await send(checkLiquidatableIx(mint, 1_000n, 700n, 3_600), stranger);
  });

  it("accepts Token-2022 mints and refuses accounts that aren't mints", async () => {
    await send(upsertParamsIx(publisher.publicKey, mint2022, base()), publisher);
    expect((await readParams(mint2022)).mint.equals(mint2022)).toBe(true);
    await fails(send(upsertParamsIx(publisher.publicKey, stranger.publicKey, base()), publisher), "AccountOwnedByWrongProgram");
  });

  it("only the admin rotates the publisher, and the old key stops working", async () => {
    const next = Keypair.generate();
    await fund(next);
    await fails(send(setPublisherIx(stranger.publicKey, stranger.publicKey), stranger), "NotAdmin");
    await send(setPublisherIx(admin.publicKey, next.publicKey), admin);
    const t = (await readParams(mint)).asOf + 30;
    await fails(send(upsertParamsIx(publisher.publicKey, mint, base({ asOf: t })), publisher), "NotPublisher");
    await send(upsertParamsIx(next.publicKey, mint, base({ asOf: t })), next);
    await send(setPublisherIx(admin.publicKey, publisher.publicKey), admin);
  });
});
