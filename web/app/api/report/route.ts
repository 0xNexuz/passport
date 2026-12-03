// Receives short failure reports from the browser (a sign-in that the wallet service refused, for example) and
// writes them to the server log, so a problem on someone's device can be diagnosed without asking them to open
// developer tools. Reports carry no tokens or signatures: the browser side only sends refusals, never successes.
import { fail, rateLimit } from "@/lib/server";

export const dynamic = "force-dynamic";

const clip = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : typeof v === "number" ? v : undefined);

export async function POST(req: Request) {
  try {
    rateLimit(req, "report", 20, 60_000);
    const text = await req.text();
    if (text.length > 4000) return new Response(null, { status: 413 });
    const b = JSON.parse(text);
    console.warn("client-report", JSON.stringify({
      kind: clip(b.kind, 40), code: clip(b.code, 80), path: clip(b.path, 120), status: clip(b.status, 6),
      body: clip(b.body, 1500), message: clip(b.message, 700), agent: clip(req.headers.get("user-agent"), 160),
    }));
    return new Response(null, { status: 204 });
  } catch (e) {
    return fail(e);
  }
}
