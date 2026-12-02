import { DEFAULT_WINDOW, isPredictable } from "@/lib/kalshi";
import { fail, fetchOpenMarkets } from "@/lib/server";

export const maxDuration = 30;
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const all = await fetchOpenMarkets(72, 8);
    const window = { nowMs: Date.now(), ...DEFAULT_WINDOW };
    const list = all
      .filter((v) => isPredictable(v.market, window).ok)
      .sort((a, b) => (b.market.volumeFp ?? 0) - (a.market.volumeFp ?? 0))
      .slice(0, 36)
      .map((v) => ({
        ticker: v.market.id,
        question: v.question,
        context: v.context,
        yesLabel: v.yesLabel,
        category: v.category,
        yesPriceBps: v.market.yesPriceBps,
        endsAt: v.market.endsAtMs,
      }));
    return Response.json({ markets: list, scanned: all.length }, { headers: { "Cache-Control": "public, s-maxage=60" } });
  } catch (e) {
    return fail(e);
  }
}
