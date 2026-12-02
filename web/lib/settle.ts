// Records finalized market results on-chain and scores the predictions waiting on them.
// The app runs this when someone opens a passport or the board, so results appear without a timer.
//
// Why anyone may trigger it: the caller supplies nothing that affects the outcome. The ticker comes from the
// on-chain registry (the program checks it against the market hash), the result is read from Kalshi by this
// server, and only a finalized yes/no is ever written. The program rejects a second result or a second score.
import "server-only";
import { ComputeBudgetProgram, PublicKey, Transaction, type Connection, type TransactionInstruction } from "@solana/web3.js";
import bs58 from "bs58";
import { resolvedOutcome } from "./kalshi";
import { PROGRAM_ID, accountDisc, decodeMarketInfo, decodePrediction, marketPda, resolveIx, scoreIx, tickerPda } from "./program";
import { connection, fetchMarket, oracle, programAccounts } from "./server";

const MAX_MARKETS = 12; // per run, so one request stays well inside the time limit
const SCORES_PER_TX = 5; // keeps each transaction under the size limit
const RECHECK_MS = 3 * 60_000; // do not ask Kalshi about the same unfinished market more often than this
const COOLDOWN_MS = 45_000; // per scope, per server instance

const notFinalUntil = new Map<string, number>();
const lastRun = new Map<string, number>();
let running: Promise<SettleResult> | null = null;

export interface SettleResult { resolved: number; scored: number; checked: number; skipped?: "cooldown" }

async function send(conn: Connection, ixs: TransactionInstruction[]): Promise<boolean> {
  const signer = oracle();
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
  // Several instructions share one transaction, so give it more room than the default compute allowance.
  const tx = new Transaction({ feePayer: signer.publicKey, blockhash, lastValidBlockHeight }).add(ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }), ...ixs);
  tx.sign(signer);
  try {
    const signature = await conn.sendRawTransaction(tx.serialize(), { maxRetries: 3 });
    // Poll for the outcome over plain HTTP; a websocket subscription is unreliable from a short-lived server function.
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 1000));
      const st = (await conn.getSignatureStatuses([signature])).value[0];
      if (st?.err) throw new Error(JSON.stringify(st.err));
      if (st && (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized")) {
        console.log("settle sent", signature, ixs.length, "instructions");
        return true;
      }
    }
    throw new Error(`not confirmed in time: ${signature}`);
  } catch (e) {
    // Expected when two visitors trigger this at once: the program refuses the second result or score.
    console.warn("settle transaction not applied:", e instanceof Error ? e.message.slice(0, 300) : e);
    return false;
  }
}

async function run(user: PublicKey | null): Promise<SettleResult> {
  const conn = connection();
  const out: SettleResult = { resolved: 0, scored: 0, checked: 0 };
  const mine = await programAccounts(conn, "Prediction", user ? { offset: 8, key: user } : undefined);
  const hashes = [...new Set(mine.map((a) => decodePrediction(a.account.data)).filter((p) => !p.scored).map((p) => p.hash.toString("hex")))];
  const now = Date.now();
  const due = hashes.filter((h) => (notFinalUntil.get(h) ?? 0) <= now).slice(0, MAX_MARKETS);
  if (due.length === 0) return out;

  const keys = due.flatMap((h) => [tickerPda(Buffer.from(h, "hex")), marketPda(Buffer.from(h, "hex"))]);
  const infos = await conn.getMultipleAccountsInfo(keys);

  for (let i = 0; i < due.length; i++) {
    const hashHex = due[i]!;
    const hash = Buffer.from(hashHex, "hex");
    const tickerAcc = infos[i * 2];
    let resolved = !!infos[i * 2 + 1];
    const lead: TransactionInstruction[] = [];
    out.checked++;

    if (!resolved) {
      if (!tickerAcc) continue; // no registered ticker: nothing this server can look up
      let outcome: 1 | 2 | null = null;
      try {
        outcome = resolvedOutcome((await fetchMarket(decodeMarketInfo(tickerAcc.data).ticker)).market); // finalized yes/no only
      } catch {
        /* Kalshi unreachable: try again on a later visit */
      }
      if (outcome === null) {
        notFinalUntil.set(hashHex, now + RECHECK_MS);
        continue;
      }
      lead.push(resolveIx(oracle().publicKey, hash, outcome));
    }

    // Everyone waiting on this market gets scored, not only the visitor who triggered the check.
    const filters = [
      { memcmp: { offset: 0, bytes: bs58.encode(accountDisc("Prediction")) } },
      { memcmp: { offset: 40, bytes: bs58.encode(hash) } },
    ];
    const waiting = (await conn.getProgramAccounts(PROGRAM_ID, { filters }))
      .map((a) => decodePrediction(a.account.data))
      .filter((p) => !p.scored);

    for (let k = 0; k < Math.max(waiting.length, lead.length ? 1 : 0); k += SCORES_PER_TX) {
      const batch = waiting.slice(k, k + SCORES_PER_TX);
      const first = k === 0 ? lead : [];
      const ok = await send(conn, [...first, ...batch.map((p) => scoreIx(new PublicKey(p.user), hash))]);
      if (ok) {
        if (first.length) { out.resolved++; resolved = true; }
        out.scored += batch.length;
      } else if (first.length) {
        break; // could not record the result; someone else may have just done it. The next visit picks up scoring.
      }
    }
  }
  if (notFinalUntil.size > 5000) notFinalUntil.clear();
  return out;
}

/** Runs one settlement pass. `user` limits the search to one forecaster's waiting calls; null checks everyone's. */
export async function settle(user: PublicKey | null): Promise<SettleResult> {
  const scope = user ? user.toBase58() : "*";
  const now = Date.now();
  if (now - (lastRun.get(scope) ?? 0) < COOLDOWN_MS) return { resolved: 0, scored: 0, checked: 0, skipped: "cooldown" };
  lastRun.set(scope, now);
  if (lastRun.size > 5000) lastRun.clear();
  // One pass at a time per server instance, so two visitors do not race each other here.
  const prev = running;
  const job = (async () => { if (prev) await prev.catch(() => null); return run(user); })();
  running = job;
  try { return await job; } finally { if (running === job) running = null; }
}
