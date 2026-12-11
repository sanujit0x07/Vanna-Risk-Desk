import { PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js";
import type { RiskParams as EngineParams } from "@riskdesk/engine";
import idl from "./idl.json" with { type: "json" };

/** Client for the risk_registry program. Discriminators come from the IDL `anchor build` writes. */

export const PROGRAM_ID = new PublicKey(idl.address);
export const BPF_LOADER_UPGRADEABLE = new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");

const ixDisc = (name: string) => Buffer.from(idl.instructions.find((i) => i.name === name)!.discriminator);
const acctDisc = (name: string) => Buffer.from(idl.accounts.find((a) => a.name === name)!.discriminator);

export const configPda = (programId = PROGRAM_ID) => PublicKey.findProgramAddressSync([Buffer.from("config")], programId)[0];
export const paramsPda = (mint: PublicKey, programId = PROGRAM_ID) =>
  PublicKey.findProgramAddressSync([Buffer.from("params"), mint.toBuffer()], programId)[0];
export const programDataPda = (programId = PROGRAM_ID) =>
  PublicKey.findProgramAddressSync([programId.toBuffer()], BPF_LOADER_UPGRADEABLE)[0];

/** What `upsert_params` takes. Mirrors the program's `ParamsInput`. */
export interface ParamsInput {
  listable: boolean;
  ltvBps: number;
  liqThresholdBps: number;
  liqBonusBps: number;
  supplyCap: bigint;
  /** 32 bytes. */
  inputsHash: Uint8Array;
  /** Up to 16 ASCII characters. */
  modelVersion: string;
  /** Unix seconds. */
  asOf: number;
}

/** What a RiskParams account holds. */
export interface RiskParamsAccount extends ParamsInput {
  mint: PublicKey;
  updatedAt: number;
  updatedSlot: bigint;
  sequence: bigint;
  bump: number;
}

export interface ConfigAccount {
  admin: PublicKey;
  publisher: PublicKey;
  bump: number;
}

// ---------------------------------------------------------------------------------------
// Encoding (Borsh, little-endian, fixed layout)

class Writer {
  private parts: Buffer[] = [];
  bytes(b: Uint8Array) {
    this.parts.push(Buffer.from(b));
    return this;
  }
  bool(v: boolean) {
    return this.bytes(Uint8Array.of(v ? 1 : 0));
  }
  u16(v: number) {
    const b = Buffer.alloc(2);
    b.writeUInt16LE(v);
    return this.bytes(b);
  }
  u64(v: bigint) {
    const b = Buffer.alloc(8);
    b.writeBigUInt64LE(v);
    return this.bytes(b);
  }
  i64(v: bigint | number) {
    const b = Buffer.alloc(8);
    b.writeBigInt64LE(BigInt(v));
    return this.bytes(b);
  }
  pubkey(k: PublicKey) {
    return this.bytes(k.toBuffer());
  }
  done() {
    return Buffer.concat(this.parts);
  }
}

export function modelVersionBytes(v: string): Uint8Array {
  const b = Buffer.from(v, "ascii");
  if (b.length > 16 || /[^\x20-\x7e]/.test(v)) throw new Error(`model version must be up to 16 ASCII characters: ${v}`);
  const out = new Uint8Array(16);
  out.set(b);
  return out;
}

export function hashBytes(hex: string): Uint8Array {
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error("inputs hash must be 64 hex characters");
  return Uint8Array.from(Buffer.from(hex, "hex"));
}

function encodeParamsInput(p: ParamsInput) {
  if (p.inputsHash.length !== 32) throw new Error("inputs hash must be 32 bytes");
  return new Writer()
    .bool(p.listable)
    .u16(p.ltvBps)
    .u16(p.liqThresholdBps)
    .u16(p.liqBonusBps)
    .u64(p.supplyCap)
    .bytes(p.inputsHash)
    .bytes(modelVersionBytes(p.modelVersion))
    .i64(p.asOf)
    .done();
}

// ---------------------------------------------------------------------------------------
// Instructions

const meta = (pubkey: PublicKey, isSigner = false, isWritable = false) => ({ pubkey, isSigner, isWritable });

export function initializeIx(admin: PublicKey, publisher: PublicKey, programId = PROGRAM_ID) {
  return new TransactionInstruction({
    programId,
    keys: [
      meta(admin, true, true),
      meta(configPda(programId), false, true),
      meta(programId),
      meta(programDataPda(programId)),
      meta(SystemProgram.programId),
    ],
    data: Buffer.concat([ixDisc("initialize"), publisher.toBuffer()]),
  });
}

export function setPublisherIx(admin: PublicKey, publisher: PublicKey, programId = PROGRAM_ID) {
  return new TransactionInstruction({
    programId,
    keys: [meta(admin, true), meta(configPda(programId), false, true)],
    data: Buffer.concat([ixDisc("set_publisher"), publisher.toBuffer()]),
  });
}

export function setAdminIx(admin: PublicKey, newAdmin: PublicKey, programId = PROGRAM_ID) {
  return new TransactionInstruction({
    programId,
    keys: [meta(admin, true), meta(configPda(programId), false, true)],
    data: Buffer.concat([ixDisc("set_admin"), newAdmin.toBuffer()]),
  });
}

export function upsertParamsIx(publisher: PublicKey, mint: PublicKey, input: ParamsInput, programId = PROGRAM_ID) {
  return new TransactionInstruction({
    programId,
    keys: [
      meta(publisher, true, true),
      meta(configPda(programId)),
      meta(mint),
      meta(paramsPda(mint, programId), false, true),
      meta(SystemProgram.programId),
    ],
    data: Buffer.concat([ixDisc("upsert_params"), encodeParamsInput(input)]),
  });
}

export function checkLoanIx(mint: PublicKey, collateralValue: bigint, debtValue: bigint, maxAgeSecs: number, programId = PROGRAM_ID) {
  return new TransactionInstruction({
    programId,
    keys: [meta(paramsPda(mint, programId))],
    data: Buffer.concat([ixDisc("check_loan"), new Writer().u64(collateralValue).u64(debtValue).i64(maxAgeSecs).done()]),
  });
}

export function checkLiquidatableIx(mint: PublicKey, collateralValue: bigint, debtValue: bigint, maxAgeSecs: number, programId = PROGRAM_ID) {
  return new TransactionInstruction({
    programId,
    keys: [meta(paramsPda(mint, programId))],
    data: Buffer.concat([ixDisc("check_liquidatable"), new Writer().u64(collateralValue).u64(debtValue).i64(maxAgeSecs).done()]),
  });
}

export function checkDepositIx(mint: PublicKey, totalSupplyAfter: bigint, maxAgeSecs: number, programId = PROGRAM_ID) {
  return new TransactionInstruction({
    programId,
    keys: [meta(paramsPda(mint, programId))],
    data: Buffer.concat([ixDisc("check_deposit"), new Writer().u64(totalSupplyAfter).i64(maxAgeSecs).done()]),
  });
}

// ---------------------------------------------------------------------------------------
// Decoding

class Reader {
  private o = 8; // skip the account discriminator
  constructor(private b: Buffer) {}
  bytes(n: number) {
    const out = this.b.subarray(this.o, this.o + n);
    this.o += n;
    return Uint8Array.from(out);
  }
  bool() {
    return this.bytes(1)[0] === 1;
  }
  u8() {
    return this.bytes(1)[0]!;
  }
  u16() {
    const v = this.b.readUInt16LE(this.o);
    this.o += 2;
    return v;
  }
  u64() {
    const v = this.b.readBigUInt64LE(this.o);
    this.o += 8;
    return v;
  }
  i64() {
    const v = this.b.readBigInt64LE(this.o);
    this.o += 8;
    return v;
  }
  pubkey() {
    return new PublicKey(this.bytes(32));
  }
}

function expectDisc(data: Buffer, name: string) {
  if (!data.subarray(0, 8).equals(acctDisc(name))) throw new Error(`not a ${name} account`);
}

export function decodeRiskParams(data: Buffer): RiskParamsAccount {
  expectDisc(data, "RiskParams");
  const r = new Reader(data);
  const mint = r.pubkey();
  const listable = r.bool();
  const ltvBps = r.u16();
  const liqThresholdBps = r.u16();
  const liqBonusBps = r.u16();
  const supplyCap = r.u64();
  const inputsHash = r.bytes(32);
  const modelVersion = Buffer.from(r.bytes(16)).toString("ascii").replace(/\0+$/, "");
  const asOf = Number(r.i64());
  const updatedAt = Number(r.i64());
  const updatedSlot = r.u64();
  const sequence = r.u64();
  const bump = r.u8();
  return { mint, listable, ltvBps, liqThresholdBps, liqBonusBps, supplyCap, inputsHash, modelVersion, asOf, updatedAt, updatedSlot, sequence, bump };
}

export function decodeConfig(data: Buffer): ConfigAccount {
  expectDisc(data, "Config");
  const r = new Reader(data);
  return { admin: r.pubkey(), publisher: r.pubkey(), bump: r.u8() };
}

// ---------------------------------------------------------------------------------------
// From the engine

/** Turn an engine result (and its snapshot's hash and time) into what `upsert_params` takes. */
export function toParamsInput(params: EngineParams, inputsHashHex: string, modelVersion: string, asOf: number): ParamsInput {
  return {
    listable: params.listable,
    ltvBps: params.ltvBps,
    liqThresholdBps: params.liqThresholdBps,
    liqBonusBps: params.liqBonusBps,
    supplyCap: BigInt(params.supplyCap),
    inputsHash: hashBytes(inputsHashHex),
    modelVersion,
    asOf,
  };
}

/** True when the published numbers are the same (hash and time aside). */
export function sameNumbers(a: ParamsInput, b: ParamsInput) {
  return (
    a.listable === b.listable &&
    a.ltvBps === b.ltvBps &&
    a.liqThresholdBps === b.liqThresholdBps &&
    a.liqBonusBps === b.liqBonusBps &&
    a.supplyCap === b.supplyCap
  );
}

/** Program error codes by name, from the IDL. */
export const ERRORS: Record<string, number> = Object.fromEntries(idl.errors.map((e) => [e.name, e.code]));
