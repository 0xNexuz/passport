import { DEFAULT_WINDOW, isPredictable } from "@/lib/kalshi";
import { fail, fetchMarket, parseTicker } from "@/lib/server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const ticker = parseTicker(new URL(req.url).searchParams.get("ticker"));
    const v = await fetchMarket(ticker);
    const check = isPredictable(v.market, { nowMs: Date.now(), ...DEFAULT_WINDOW });
    return Response.json({
      ticker: v.market.id,
      question: v.question,
      context: v.context,
      yesLabel: v.yesLabel,
      rule: v.rule,
      category: v.category,
      group: v.group,
      yesPriceBps: v.market.yesPriceBps,
      endsAt: v.market.endsAtMs,
      predictable: check.ok,
      reason: check.ok ? null : check.reason,
    });
  } catch (e) {
    return fail(e);
  }
}
