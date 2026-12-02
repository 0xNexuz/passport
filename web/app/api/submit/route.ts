// Broadcasts a fully signed commit transaction. It only accepts transactions this server built:
// fee payer is the oracle, every instruction targets the passport program, all signatures verify.
import { Transaction } from "@solana/web3.js";
import { PROGRAM_ID } from "@/lib/program";
import { HttpError, connection, fail, oracle, rateLimit } from "@/lib/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    rateLimit(req, "submit", 8, 60_000);
    const body = await req.json().catch(() => null);
    if (!body || typeof body.transaction !== "string" || body.transaction.length > 4000) throw new HttpError(400, "Bad request.");

    let tx: Transaction;
    try {
      tx = Transaction.from(Buffer.from(body.transaction, "base64"));
    } catch {
      throw new HttpError(400, "That transaction could not be read.");
    }
    const signer = oracle();
    if (!tx.feePayer?.equals(signer.publicKey)) throw new HttpError(400, "This is not a transaction from this app.");
    if (tx.instructions.length === 0 || tx.instructions.length > 2 || !tx.instructions.every((ix) => ix.programId.equals(PROGRAM_ID))) {
      throw new HttpError(400, "This is not a transaction from this app.");
    }
    if (!tx.verifySignatures(true)) {
      throw new HttpError(400, "A signature is missing or does not match. Please try again from the start.");
    }

    const conn = connection();
    let signature: string;
    try {
      signature = await conn.sendRawTransaction(tx.serialize(), { maxRetries: 3 });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      if (/0x177a\b|StaleAttestation/i.test(msg)) throw new HttpError(409, "That took a little too long, so the price it was stamped against is out of date. Nothing was recorded. Please stamp again.");
      if (/blockhash/i.test(msg)) throw new HttpError(409, "That took too long and the request expired. Please try again.");
      if (/already in use|0x0\b/.test(msg)) throw new HttpError(409, "You already made a call on this market.");
      console.error("send failed", msg);
      throw new HttpError(502, "The network rejected the transaction. Please try again.");
    }
    const { blockhash, lastValidBlockHeight } = { blockhash: tx.recentBlockhash!, lastValidBlockHeight: tx.lastValidBlockHeight ?? (await conn.getBlockHeight()) + 150 };
    const result = await conn.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, "confirmed").catch(() => null);
    if (result?.value.err) throw new HttpError(502, "The transaction failed on the network. Nothing was recorded.");
    return Response.json({ signature, confirmed: !!result });
  } catch (e) {
    return fail(e);
  }
}
