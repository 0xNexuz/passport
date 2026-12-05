import { connection, fail, fetchMarket, parsePubkey, programAccounts, readConfig } from "@/lib/server";
import { decodeMarketInfo, decodeMarketResult, decodePassport, decodePrediction, marketPda, passportPda, tickerPda } from "@/lib/program";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(req: Request) {
  try {
    const user = parsePubkey(new URL(req.url).searchParams.get("address"));
    const conn = connection();
    const [config, passInfo, predAccounts] = await Promise.all([
      readConfig(conn),
      conn.getAccountInfo(passportPda(user)),
      programAccounts(conn, "Prediction", { offset: 8, key: user }),
    ]);
    const preds = predAccounts.map((a) => ({ ...decodePrediction(a.account.data), account: a.pubkey.toBase58() })).sort((a, b) => b.committedAt - a.committedAt);
    const keys = preds.flatMap((p) => [tickerPda(p.hash), marketPda(p.hash)]);
    const infos = keys.length ? await conn.getMultipleAccountsInfo(keys) : [];

    const entries = await Promise.all(
      preds.map(async (p, i) => {
        const tickerAcc = infos[i * 2];
        const resultAcc = infos[i * 2 + 1];
        const ticker = tickerAcc ? decodeMarketInfo(tickerAcc.data).ticker : null;
        const outcome = resultAcc ? decodeMarketResult(resultAcc.data).outcome : null;
        let question = ticker ?? "Unknown market";
        let endsAt: number | null = null;
        let detail: { title: string; context: string | null; yesLabel: string | null; rule: string | null; group: string } | null = null;
        if (ticker) {
          try {
            const v = await fetchMarket(ticker);
            question = v.yesLabel && !v.question.includes(v.yesLabel) ? `${v.question} (${v.yesLabel})` : v.question;
            if (v.context) question = `${v.context}: ${question}`;
            endsAt = v.market.endsAtMs;
            detail = { title: v.question, context: v.context, yesLabel: v.yesLabel, rule: v.rule, group: v.group };
          } catch {
            /* keep the ticker as the label */
          }
        }
        return {
          ticker, question, endsAt,
          probBps: p.probBps, marketPriceBps: p.marketPriceBps, committedAt: p.committedAt,
          outcome: outcome === 1 ? "yes" : outcome === 2 ? "no" : null,
          scored: p.scored,
          // The on-chain account that holds this call, and the market's own wording, for the call's page.
          account: p.account,
          detail,
        };
      }),
    );

    const pass = passInfo ? decodePassport(passInfo.data) : null;
    return Response.json({
      address: user.toBase58(),
      exists: !!pass,
      nScored: pass?.nScored ?? 0,
      skillBps: pass?.skillBps ?? 0,
      tier: pass?.tier ?? 0,
      minScored: config.minScored,
      tierBps: config.tierBps,
      entries,
    });
  } catch (e) {
    return fail(e);
  }
}
