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
export const tickerPda = (hash: Uint8Array) => pda(Buffer.from("ticker"), hash);

/** First 8 bytes of every account of a given type, used to find accounts with getProgramAccounts. */
export const accountDisc = (name: "MarketInfo" | "Prediction" | "Passport" | "MarketResult") =>
  createHash("sha256").update(`account:${name}`).digest().subarray(0, 8);

const meta = (pubkey: PublicKey, isSigner: boolean, isWritable: boolean) => ({ pubkey, isSigner, isWritable });

function checkHash(hash: Uint8Array) {
  if (hash.length !== 32) throw new Error("market hash must be 32 bytes");
}

/** `attestedSlot` is the slot at which the oracle read the price. The program rejects the commit if it lands more than 75 slots later. */
export function commitIx(user: PublicKey, oracle: PublicKey, hash: Uint8Array, probBps: number, priceBps: number, attestedSlot: number) {
  checkHash(hash);
  for (const v of [probBps, priceBps]) {
    if (!Number.isInteger(v) || v < 0 || v > 65535) throw new Error("bps must be a u16 integer");
  }
  if (!Number.isSafeInteger(attestedSlot) || attestedSlot < 0) throw new Error("attested slot must be a non-negative integer");
  const tail = Buffer.alloc(12);
  tail.writeUInt16LE(probBps, 0);
  tail.writeUInt16LE(priceBps, 2);
  tail.writeBigUInt64LE(BigInt(attestedSlot), 4);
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

/** Records hash -> ticker on-chain. The program verifies the hash, so it is safe for anyone to send. */
export function registerIx(payer: PublicKey, hash: Uint8Array, ticker: string) {
  checkHash(hash);
  const t = Buffer.from(ticker, "utf8");
  if (t.length === 0 || t.length > 64) throw new Error("ticker must be 1 to 64 bytes");
  const len = Buffer.alloc(4);
  len.writeUInt32LE(t.length, 0);
  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      meta(payer, true, true),
      meta(tickerPda(hash), false, true),
      meta(SystemProgram.programId, false, false),
    ],
    data: Buffer.concat([disc("register_market"), Buffer.from(hash), len, t]),
  });
}

/** 8 disc | market_hash 32 | ticker (u32 length + bytes) | bump u8 */
export function decodeMarketInfo(data: Buffer) {
  if (data.length < 8 + 32 + 4) throw new Error("market info account too short");
  const len = data.readUInt32LE(40);
  if (len > 64 || data.length < 44 + len) throw new Error("market info ticker length is invalid");
  return { hash: Buffer.from(data.subarray(8, 40)), ticker: data.subarray(44, 44 + len).toString("utf8") };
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
    hash: Buffer.from(data.subarray(40, 72)),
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
