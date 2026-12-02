// Prints the same lines as the Rust test `print_instruction_encodings`, for comparison.
import { PublicKey } from "@solana/web3.js";
import { createHash } from "node:crypto";
import { commitIx, dumpIx, registerIx, resolveIx, scoreIx } from "./lib";

const user = new PublicKey(Buffer.alloc(32, 7));
const oracle = new PublicKey(Buffer.alloc(32, 9));
const h = new Uint8Array(32).fill(3);
console.log(dumpIx("commit", commitIx(user, oracle, h, 6300, 4200, 123456789)));
console.log(dumpIx("resolve", resolveIx(oracle, h, 2)));
console.log(dumpIx("score", scoreIx(user, h)));
const t = "KXWMTCC-26DEC05-T99";
console.log(dumpIx("register", registerIx(oracle, createHash("sha256").update(`kalshi:${t}`).digest(), t)));
