// Builds the commit transaction on the server and signs it with the oracle key.
// The client can only add its own signature: changing anything invalidates the oracle's.
import { LAMPORTS_PER_SOL, Transaction } from "@solana/web3.js";
import { DEFAULT_WINDOW, isPredictable, marketHash } from "@/lib/kalshi";
import { commitIx, marketPda, predictionPda, registerIx } from "@/lib/program";
import { HttpError, connection, fail, fetchMarket, oracle, parsePubkey, parseTicker, rateLimit, signedInUser } from "@/lib/server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const MIN_ORACLE_BALANCE = 0.15 * LAMPORTS_PER_SOL;

export async function POST(req: Request) {
  try {
    rateLimit(req, "commit", 8, 60_000);
    // Each call costs the oracle rent, so only signed-in people may ask for one, with a cap per person.
    const person = await signedInUser(req);
    if (person) {
      rateLimit(req, "commit-user", 6, 60_000, person);
      rateLimit(req, "commit-user-day", 60, 24 * 3_600_000, person);
    }
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") throw new HttpError(400, "Bad request.");
    const ticker = parseTicker(body.ticker);
    const user = parsePubkey(body.user);
    const prob = Number(body.prob);
    if (!Number.isInteger(prob) || prob < 1 || prob > 99) throw new HttpError(400, "Your call must be a whole number from 1 to 99.");

    const signer = oracle();
    const conn = connection();
    const v = await fetchMarket(ticker); // fresh price: this is what gets attested
    const check = isPredictable(v.market, { nowMs: Date.now(), ...DEFAULT_WINDOW });
    if (!check.ok) throw new HttpError(409, `This market cannot be predicted right now (${check.reason}).`);

    const hash = marketHash(v.market);
    // The slot goes into the attestation: the program refuses the commit if it lands more than ~30 seconds later,
    // so a signed price cannot be held back until the market has moved.
    const [attestedSlot, existing, resolved, balance, latest] = await Promise.all([
      conn.getSlot("confirmed"),
      conn.getAccountInfo(predictionPda(user, hash)),
      conn.getAccountInfo(marketPda(hash)),
      conn.getBalance(signer.publicKey),
      conn.getLatestBlockhash(),
    ]);
    if (existing) throw new HttpError(409, "You already made a call on this market. Calls cannot be changed.");
    if (resolved) throw new HttpError(409, "This market already has a result.");
    if (balance < MIN_ORACLE_BALANCE) throw new HttpError(503, "The demo has run out of network fees. Please tell the team.");

    const tx = new Transaction({ feePayer: signer.publicKey, ...latest })
      .add(registerIx(signer.publicKey, hash, v.market.id))
      .add(commitIx(user, signer.publicKey, hash, prob * 100, v.market.yesPriceBps!, attestedSlot));
    tx.partialSign(signer);

    return Response.json({
      serverTime: Date.now(), // lets the page spot a wrong device clock before asking for a signature
      transaction: tx.serialize({ requireAllSignatures: false }).toString("base64"),
      marketPriceBps: v.market.yesPriceBps,
      probBps: prob * 100,
      ticker: v.market.id,
    });
  } catch (e) {
    return fail(e);
  }
}
