import { marketHash } from "@/lib/kalshi";
import { predictionPda } from "@/lib/program";
import { connection, fail, parsePubkey, parseTicker, rateLimit } from "@/lib/server";

export const dynamic = "force-dynamic";

/**
 * The transactions behind one call: the one that stamped it and, once scored, the one that scored it.
 * The address is derived here from the forecaster and the market, so this only ever looks up a call's own account.
 */
export async function GET(req: Request) {
  try {
    rateLimit(req, "call", 30, 60_000);
    const q = new URL(req.url).searchParams;
    const user = parsePubkey(q.get("address"));
    const ticker = parseTicker(q.get("ticker"));
    const account = predictionPda(user, marketHash({ source: "kalshi", id: ticker }));
    // Newest first. A call's account is touched when it is stamped and again when it is scored, so the oldest is the stamp.
    const sigs = (await connection().getSignaturesForAddress(account, { limit: 25 })).filter((s) => !s.err);
    const stamp = sigs.at(-1);
    const latest = sigs.length > 1 ? sigs[0] : undefined;
    const view = (s: typeof stamp) => (s ? { signature: s.signature, at: s.blockTime ?? null } : null);
    return Response.json({ account: account.toBase58(), stamped: view(stamp), scored: view(latest) });
  } catch (e) {
    return fail(e);
  }
}
