import { DEFAULT_WINDOW, isPredictable } from "@/lib/kalshi";
import { fail, fetchOpenMarkets } from "@/lib/server";

export const maxDuration = 30;
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    // Two scans side by side: the next 3 days (quick results) and days 3 to 5 (more choice). Scanning them separately
    // means a long list of later markets can never push the soon-to-finish ones out of the scan.
    const [soon, later] = await Promise.all([fetchOpenMarkets(72, 8), fetchOpenMarkets(120, 5, 72).catch(() => [])]);
    const all = [...soon, ...later];
    const window = { nowMs: Date.now(), ...DEFAULT_WINDOW };
    const cut = window.nowMs + 72 * 3_600_000;
    const seen = new Set<string>();
    const ok = all
      .filter((v) => !seen.has(v.market.id) && !!seen.add(v.market.id) && isPredictable(v.market, window).ok)
      .sort((a, b) => (b.market.volumeFp ?? 0) - (a.market.volumeFp ?? 0));
    // At most three questions per event (the busiest ones), so one event with a dozen thresholds cannot fill the page.
    const perEvent = new Map<string, number>();
    const varied = ok.filter((v) => {
      const event = v.market.id.split("-").slice(0, -1).join("-");
      const n = (perEvent.get(event) ?? 0) + 1;
      perEvent.set(event, n);
      return n <= 3;
    });
    // Quick-result markets first, then the later ones.
    const list = [...varied.filter((v) => v.market.endsAtMs <= cut).slice(0, 40), ...varied.filter((v) => v.market.endsAtMs > cut).slice(0, 24)]
      .map((v) => ({
        ticker: v.market.id,
        question: v.question,
        context: v.context,
        yesLabel: v.yesLabel,
        category: v.category,
        group: v.group,
        yesPriceBps: v.market.yesPriceBps,
        endsAt: v.market.endsAtMs,
      }));
    return Response.json({ markets: list, scanned: all.length }, { headers: { "Cache-Control": "public, s-maxage=60" } });
  } catch (e) {
    return fail(e);
  }
}
