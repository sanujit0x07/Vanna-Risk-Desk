import { createHash } from "node:crypto";
import { Keypair, PublicKey } from "@solana/web3.js";
import { describe, expect, it } from "vitest";
import {
  ERRORS,
  checkLoanIx,
  configPda,
  decodeConfig,
  decodeRiskParams,
  hashBytes,
  modelVersionBytes,
  paramsPda,
  PROGRAM_ID,
  sameNumbers,
  toParamsInput,
  upsertParamsIx,
  type ParamsInput,
} from "../src/index.js";
import idl from "../src/idl.json" with { type: "json" };

const anchorDisc = (kind: "global" | "account", name: string) =>
  [...createHash("sha256").update(`${kind}:${name}`).digest().subarray(0, 8)];

const input: ParamsInput = {
  listable: true,
  ltvBps: 7180,
  liqThresholdBps: 8290,
  liqBonusBps: 440,
  supplyCap: 1_234_567_890_123n,
  inputsHash: hashBytes("ab".repeat(32)),
  modelVersion: "rd-0.1.0",
  asOf: 1_797_000_000,
};

describe("registry client", () => {
  it("IDL discriminators follow Anchor's scheme", () => {
    for (const ix of idl.instructions) expect(ix.discriminator).toEqual(anchorDisc("global", ix.name));
    for (const a of idl.accounts) expect(a.discriminator).toEqual(anchorDisc("account", a.name));
  });

  it("encodes upsert_params with the program's fixed layout", () => {
    const publisher = Keypair.generate().publicKey;
    const mint = Keypair.generate().publicKey;
    const ix = upsertParamsIx(publisher, mint, input);
    expect(ix.programId.equals(PROGRAM_ID)).toBe(true);
    expect(ix.data.length).toBe(8 + 1 + 2 + 2 + 2 + 8 + 32 + 16 + 8);
    expect([...ix.data.subarray(0, 8)]).toEqual(anchorDisc("global", "upsert_params"));
    expect(ix.data.readUInt16LE(9)).toBe(7180);
    expect(ix.data.readBigUInt64LE(15)).toBe(1_234_567_890_123n);
    expect(ix.keys.map((k) => [k.isSigner, k.isWritable])).toEqual([
      [true, true],
      [false, false],
      [false, false],
      [false, true],
      [false, false],
    ]);
    expect(ix.keys[3]!.pubkey.equals(paramsPda(mint))).toBe(true);
  });

  it("decodes what it would store", () => {
    const mint = Keypair.generate().publicKey;
    const ix = upsertParamsIx(Keypair.generate().publicKey, mint, input);
    // Account = discriminator, mint, the input fields, then updated_at, updated_slot, sequence, bump.
    const tail = Buffer.alloc(8 + 8 + 8 + 1);
    tail.writeBigInt64LE(1_797_000_100n, 0);
    tail.writeBigUInt64LE(42n, 8);
    tail.writeBigUInt64LE(3n, 16);
    tail.writeUInt8(254, 24);
    const data = Buffer.concat([Buffer.from(anchorDisc("account", "RiskParams")), mint.toBuffer(), ix.data.subarray(8), tail]);
    const p = decodeRiskParams(data);
    expect(p.mint.equals(mint)).toBe(true);
    expect(p).toMatchObject({ listable: true, ltvBps: 7180, liqThresholdBps: 8290, liqBonusBps: 440, supplyCap: 1_234_567_890_123n });
    expect(p).toMatchObject({ modelVersion: "rd-0.1.0", asOf: 1_797_000_000, updatedAt: 1_797_000_100, updatedSlot: 42n, sequence: 3n, bump: 254 });
    expect(Buffer.from(p.inputsHash).toString("hex")).toBe("ab".repeat(32));
    expect(() => decodeConfig(data)).toThrow(/not a Config/);
  });

  it("maps an engine result and refuses bad hashes and versions", () => {
    const p = toParamsInput({ listable: true, ltvBps: 5000, liqThresholdBps: 6000, liqBonusBps: 600, supplyCap: "99" }, "cd".repeat(32), "rd-0.1.0", 10);
    expect(p.supplyCap).toBe(99n);
    expect(sameNumbers(p, { ...p, asOf: 11, inputsHash: new Uint8Array(32) })).toBe(true);
    expect(sameNumbers(p, { ...p, ltvBps: 5001 })).toBe(false);
    expect(() => hashBytes("xyz")).toThrow();
    expect(() => modelVersionBytes("a-very-long-model-version")).toThrow();
  });

  it("derives stable addresses and names errors", () => {
    const mint = new PublicKey("EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm");
    expect(paramsPda(mint).equals(paramsPda(mint))).toBe(true);
    expect(configPda().equals(paramsPda(mint))).toBe(false);
    expect(ERRORS.OverMaxLtv).toBeGreaterThanOrEqual(6000);
    expect(checkLoanIx(mint, 100n, 50n, 3600).keys).toHaveLength(1);
  });
});
