// Hand-encoded client for the passport program. Byte layouts are checked against the Rust
// client by `cargo test -p passport-tests print_instruction_encodings` (see scripts/README).
import { createHash } from "node:crypto";
import { PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js";

export const PROGRAM_ID = new PublicKey("C9U6SQGK8AkDGPZv3miYz7GZj7Pi795hiBrbWSztXZ8W");

const disc = (name: string) => createHash("sha256").update(`global:${name}`).digest().subarray(0, 8);
const pda = (...seeds: (Buffer | Uint8Array)[]) => PublicKey.findProgramAddressSync(seeds, PROGRAM_ID)[0];

export const configPda = () => pda(Buffer.from("config"));
export const marketPda = (hash: Uint8Array) => pda(Buffer.from("market"), hash);
export const predictionPda = (user: PublicKey, hash: Uint8Array) => pda(Buffer.from("pred"), user.toBuffer(), hash);
export const passportPda = (user: PublicKey) => pda(Buffer.from("passport"), user.toBuffer());

const meta = (pubkey: PublicKey, isSigner: boolean, isWritable: boolean) => ({ pubkey, isSigner, isWritable });

function checkHash(hash: Uint8Array) {
  if (hash.length !== 32) throw new Error("market hash must be 32 bytes");
}

export function commitIx(user: PublicKey, oracle: PublicKey, hash: Uint8Array, probBps: number, priceBps: number) {
  checkHash(hash);
  for (const v of [probBps, priceBps]) {
    if (!Number.isInteger(v) || v < 0 || v > 65535) throw new Error("bps must be a u16 integer");
  }
  const tail = Buffer.alloc(4);
  tail.writeUInt16LE(probBps, 0);
  tail.writeUInt16LE(priceBps, 2);
  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      meta(configPda(), false, false),
      meta(user, true, false),
      meta(oracle, true, true),
      meta(predictionPda(user, hash), false, true),
      meta(passportPda(user), false, true),
      meta(marketPda(hash), false, false),
      meta(SystemProgram.programId, false, false),
    ],
    data: Buffer.concat([disc("commit_prediction"), Buffer.from(hash), tail]),
  });
}

export function resolveIx(oracle: PublicKey, hash: Uint8Array, outcome: 1 | 2) {
  checkHash(hash);
  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      meta(configPda(), false, false),
      meta(oracle, true, true),
      meta(marketPda(hash), false, true),
      meta(SystemProgram.programId, false, false),
    ],
    data: Buffer.concat([disc("resolve_market"), Buffer.from(hash), Buffer.from([outcome])]),
  });
}

export function scoreIx(user: PublicKey, hash: Uint8Array) {
  checkHash(hash);
  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      meta(configPda(), false, false),
      meta(predictionPda(user, hash), false, true),
      meta(marketPda(hash), false, false),
      meta(passportPda(user), false, true),
    ],
    data: Buffer.from(disc("score_prediction")),
  });
}

export interface PassportState {
  user: string;
  nScored: number;
  sumUserBrier: bigint;
  sumMarketBrier: bigint;
  skillBps: number;
  tier: number;
}

/** 8 disc | user 32 | n u32 | sum_user u64 | sum_market u64 | skill i32 | tier u8 | bump u8 */
export function decodePassport(data: Buffer): PassportState {
  if (data.length < 8 + 32 + 4 + 8 + 8 + 4 + 1 + 1) throw new Error("passport account too short");
  return {
    user: new PublicKey(data.subarray(8, 40)).toBase58(),
    nScored: data.readUInt32LE(40),
    sumUserBrier: data.readBigUInt64LE(44),
    sumMarketBrier: data.readBigUInt64LE(52),
    skillBps: data.readInt32LE(60),
    tier: data.readUInt8(64),
  };
}

/** 8 disc | market_hash 32 | outcome u8 | resolved_at i64 | bump u8 */
export function decodeMarketResult(data: Buffer) {
  if (data.length < 8 + 32 + 1 + 8 + 1) throw new Error("market result account too short");
  return { outcome: data.readUInt8(40), resolvedAt: Number(data.readBigInt64LE(41)) };
}

/** 8 disc | user 32 | hash 32 | prob u16 | price u16 | committed_at i64 | slot u64 | scored u8 | bump u8 */
export function decodePrediction(data: Buffer) {
  if (data.length < 8 + 32 + 32 + 2 + 2 + 8 + 8 + 1 + 1) throw new Error("prediction account too short");
  return {
    user: new PublicKey(data.subarray(8, 40)).toBase58(),
    probBps: data.readUInt16LE(72),
    marketPriceBps: data.readUInt16LE(74),
    committedAt: Number(data.readBigInt64LE(76)),
    scored: data.readUInt8(92) === 1,
  };
}

export function dumpIx(name: string, ix: TransactionInstruction): string {
  const metas = ix.keys.map((k) => `${k.pubkey.toBase58()}:${k.isSigner ? "s" : "-"}${k.isWritable ? "w" : "-"}`);
  return `IX ${name} ${ix.data.toString("hex")} ${metas.join(",")}`;
}
