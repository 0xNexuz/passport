// The tier rules as they are set on-chain right now, so the "How it works" page never quotes stale numbers.
import { connection, fail, readConfig } from "@/lib/server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const c = await readConfig(connection());
    return Response.json({ minScored: c.minScored, tierBps: c.tierBps }, { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600" } });
  } catch (e) {
    return fail(e);
  }
}
