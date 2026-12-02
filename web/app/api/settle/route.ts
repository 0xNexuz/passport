// Checks for finished markets and records their results. The passport and board pages call this in the
// background, so results appear when people look. Safe to call by anyone: see lib/settle.ts.
import { fail, parsePubkey, rateLimit } from "@/lib/server";
import { settle } from "@/lib/settle";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    rateLimit(req, "settle", 6, 60_000);
    const body = await req.json().catch(() => ({}));
    const user = body && typeof body.address === "string" ? parsePubkey(body.address) : null;
    return Response.json(await settle(user));
  } catch (e) {
    return fail(e);
  }
}
