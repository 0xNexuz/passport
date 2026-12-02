// One-time setup of the passport program's config account. Run right after `anchor deploy`.
//
//   node scripts/init-config.mjs --oracle <ORACLE_PUBKEY> [--min 10 --t1 300 --t2 800 --t3 1500]
//                                [--url https://api.devnet.solana.com] [--admin ~/.config/solana/id.json]
//                                [--dry-run]
//
// The admin wallet signs and pays. Whoever initializes first becomes admin, so do not wait.
// Reads the admin keypair from disk; never prints it.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import {
  Connection, Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";

export const PROGRAM_ID = new PublicKey("C9U6SQGK8AkDGPZv3miYz7GZj7Pi795hiBrbWSztXZ8W");

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
const flag = (name) => process.argv.includes(`--${name}`);

function int(name, fallback) {
  const n = Number(arg(name, fallback));
  if (!Number.isInteger(n)) throw new Error(`--${name} must be an integer`);
  return n;
}

export function initializeConfigData(oracle, min, t1, t2, t3) {
  const disc = createHash("sha256").update("global:initialize_config").digest().subarray(0, 8);
  const body = Buffer.alloc(32 + 4 + 4 + 4 + 4);
  oracle.toBuffer().copy(body, 0);
  body.writeUInt32LE(min, 32);
  body.writeInt32LE(t1, 36);
  body.writeInt32LE(t2, 40);
  body.writeInt32LE(t3, 44);
  return Buffer.concat([disc, body]);
}

function decodeConfig(data) {
  // 8 discriminator | admin 32 | oracle 32 | min u32 | t1 i32 | t2 i32 | t3 i32 | bump u8
  return {
    admin: new PublicKey(data.subarray(8, 40)).toBase58(),
    oracle: new PublicKey(data.subarray(40, 72)).toBase58(),
    min_scored: data.readUInt32LE(72),
    tier1_bps: data.readInt32LE(76),
    tier2_bps: data.readInt32LE(80),
    tier3_bps: data.readInt32LE(84),
  };
}

const oracleArg = arg("oracle");
if (!oracleArg) throw new Error("--oracle <pubkey> is required");
const oracle = new PublicKey(oracleArg);
const [min, t1, t2, t3] = [int("min", 10), int("t1", 300), int("t2", 800), int("t3", 1500)];
if (!(min >= 1 && t1 > 0 && t1 <= t2 && t2 <= t3 && t3 <= 10000)) {
  throw new Error("thresholds must satisfy min>=1, 0<t1<=t2<=t3<=10000");
}
const data = initializeConfigData(oracle, min, t1, t2, t3);
const [config] = PublicKey.findProgramAddressSync([Buffer.from("config")], PROGRAM_ID);

if (flag("dry-run")) {
  console.log(`INITDATA ${data.toString("hex")}`);
  console.log(`CONFIGPDA ${config.toBase58()}`);
  process.exit(0);
}

const url = arg("url", "https://api.devnet.solana.com");
const adminPath = arg("admin", `${homedir()}/.config/solana/id.json`).replace(/^~/, homedir());
const admin = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(adminPath, "utf8"))));
const conn = new Connection(url, "confirmed");

console.log(`cluster: ${url}\nprogram: ${PROGRAM_ID.toBase58()}\nconfig:  ${config.toBase58()}\nadmin:   ${admin.publicKey.toBase58()}`);

const existing = await conn.getAccountInfo(config);
if (existing) {
  console.log("Config ALREADY EXISTS. Not sending anything. Current values:");
  console.log(decodeConfig(existing.data));
  process.exit(existing.owner.equals(PROGRAM_ID) ? 0 : 1);
}
if (!(await conn.getAccountInfo(PROGRAM_ID))) throw new Error("program is not deployed on this cluster");

const ix = new TransactionInstruction({
  programId: PROGRAM_ID,
  keys: [
    { pubkey: config, isSigner: false, isWritable: true },
    { pubkey: admin.publicKey, isSigner: true, isWritable: true },
    { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
  ],
  data,
});
const sig = await sendAndConfirmTransaction(conn, new Transaction().add(ix), [admin]);
console.log(`initialized. signature: ${sig}`);
const after = await conn.getAccountInfo(config);
console.log(decodeConfig(after.data));
