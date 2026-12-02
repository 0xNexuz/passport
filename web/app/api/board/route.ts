import { connection, fail, programAccounts, readConfig } from "@/lib/server";
import { decodePassport } from "@/lib/program";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET() {
  try {
    const conn = connection();
    const [config, accounts, preds] = await Promise.all([
      readConfig(conn),
      programAccounts(conn, "Passport"),
      programAccounts(conn, "Prediction"),
    ]);
    const calls = new Map<string, number>();
    for (const a of preds) {
      const user = a.account.data.subarray(8, 40).toString("hex");
      calls.set(user, (calls.get(user) ?? 0) + 1);
    }
    const all = accounts.map((a) => {
      const p = decodePassport(a.account.data);
      return { address: p.user, nScored: p.nScored, skillBps: p.skillBps, tier: p.tier, calls: calls.get(a.account.data.subarray(8, 40).toString("hex")) ?? 0 };
    });
    const ranked = all.filter((p) => p.nScored >= config.minScored).sort((a, b) => b.skillBps - a.skillBps).slice(0, 100);
    const warming = all.filter((p) => p.nScored < config.minScored).sort((a, b) => b.nScored - a.nScored || b.calls - a.calls).slice(0, 50);
    return Response.json({ minScored: config.minScored, ranked, warming, passports: all.length }, { headers: { "Cache-Control": "public, s-maxage=30" } });
  } catch (e) {
    return fail(e);
  }
}
