// Prints the same lines as the Rust test `print_instruction_encodings`, for comparison.
import { PublicKey } from "@solana/web3.js";
import { commitIx, dumpIx, resolveIx, scoreIx } from "./lib";

const user = new PublicKey(Buffer.alloc(32, 7));
const oracle = new PublicKey(Buffer.alloc(32, 9));
const h = new Uint8Array(32).fill(3);
console.log(dumpIx("commit", commitIx(user, oracle, h, 6300, 4200)));
console.log(dumpIx("resolve", resolveIx(oracle, h, 2)));
console.log(dumpIx("score", scoreIx(user, h)));
