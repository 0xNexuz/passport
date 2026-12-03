// The share card: a 1200 x 630 picture of a passport, drawn on the server from on-chain numbers.
// Link previews (X, WhatsApp, Telegram) and the Save image / Share buttons all use this one route.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { CREATURES, TIERS, creatureFor, creaturePixels, parseKind } from "@/components/creatures";
import { short, signedPct } from "@/components/format";
import { fail, parsePubkey, passportSummary, rateLimit } from "@/lib/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const INK = "#17150F";
const MUTED = "#5F5B53";
const font = (file: string) => readFile(join(process.cwd(), "assets/fonts", file));
let fonts: Promise<Array<{ name: string; data: Buffer; weight: 400 | 500 | 600 | 700; style: "normal" }>> | null = null;
const loadFonts = () =>
  (fonts ??= Promise.all([
    font("instrument-serif-latin-400-normal.woff").then((data) => ({ name: "Serif", data, weight: 400 as const, style: "normal" as const })),
    font("space-mono-latin-400-normal.woff").then((data) => ({ name: "Mono", data, weight: 400 as const, style: "normal" as const })),
    font("space-mono-latin-700-normal.woff").then((data) => ({ name: "Mono", data, weight: 700 as const, style: "normal" as const })),
    font("caveat-latin-600-normal.woff").then((data) => ({ name: "Hand", data, weight: 600 as const, style: "normal" as const })),
    font("inter-latin-500-normal.woff").then((data) => ({ name: "Sans", data, weight: 500 as const, style: "normal" as const })),
  ]).catch((e) => {
    fonts = null;
    throw e;
  }));

function Creature({ kind, unit }: { kind: number; unit: number }) {
  return (
    <div style={{ display: "flex", position: "relative", width: 16 * unit, height: 13 * unit }}>
      {creaturePixels(kind).map(([x, y, w, h, fill], i) => (
        <div key={i} style={{ position: "absolute", left: x * unit, top: y * unit, width: w * unit, height: h * unit, background: fill }} />
      ))}
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", width: 262 }}>
      <div style={{ fontFamily: "Mono", fontSize: 17, letterSpacing: 1, color: MUTED }}>{label}</div>
      <div style={{ fontFamily: "Hand", fontSize: 46, lineHeight: 1.1, color: "#2B3FA8", borderBottom: "2px dashed #8C8676" }}>{value}</div>
    </div>
  );
}

const frame = { width: "100%", height: "100%", display: "flex", background: "#232B5C", padding: 18 } as const;
const page = { flex: 1, display: "flex", background: "#FBFAF6", borderRadius: 14, padding: "40px 48px", position: "relative" } as const;

export async function GET(req: Request) {
  try {
    rateLimit(req, "card", 40, 60_000);
    const q = new URL(req.url).searchParams;
    const size = { width: 1200, height: 630 };
    const headers: Record<string, string> = { "Cache-Control": "public, max-age=60, s-maxage=60, stale-while-revalidate=300" };
    if (q.get("dl") === "1") headers["Content-Disposition"] = 'attachment; filename="forecaster-passport.png"';

    // No address: the card for the app itself (used when the home page link is shared).
    if (!q.get("address")) {
      return new ImageResponse(
        (
          <div style={frame}>
            <div style={{ ...page, alignItems: "center", gap: 56 }}>
              <Creature kind={0} unit={24} />
              <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
                <div style={{ fontFamily: "Mono", fontSize: 20, letterSpacing: 2, color: MUTED }}>FORECASTER PASSPORT · BUILT ON SOLANA</div>
                <div style={{ fontFamily: "Serif", fontSize: 84, lineHeight: 1, color: INK, marginTop: 18 }}>Prove you can call it before you bet a cent.</div>
                <div style={{ fontFamily: "Sans", fontSize: 28, color: MUTED, marginTop: 24 }}>Free calls on real markets, stamped on-chain and scored against the market&apos;s own price.</div>
              </div>
            </div>
          </div>
        ),
        { ...size, fonts: await loadFonts(), headers },
      );
    }

    const user = parsePubkey(q.get("address"));
    const address = user.toBase58();
    const kind = parseKind(q.get("c")) ?? creatureFor(address);
    const s = await passportSummary(user);
    const has = s.nScored > 0;
    const up = s.skillBps >= 0;

    return new ImageResponse(
      (
        <div style={frame}>
          <div style={{ ...page, flexDirection: "column", justifyContent: "space-between" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontFamily: "Mono", fontSize: 20, letterSpacing: 2, color: MUTED }}>
              <div style={{ display: "flex" }}>FORECASTER PASSPORT · SOLANA DEVNET</div>
              <div style={{ display: "flex", padding: "8px 16px", border: "4px solid #C4291C", borderRadius: 10, color: "#C4291C", fontWeight: 700, transform: "rotate(-3deg)" }}>SCORED VS THE MARKET</div>
            </div>

            <div style={{ display: "flex", gap: 52, alignItems: "center" }}>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "22px 22px 12px", background: "#F0EBDD", border: "2px dashed #8C8676", borderRadius: 10, transform: "rotate(-2deg)" }}>
                <Creature kind={kind} unit={18} />
                <div style={{ fontFamily: "Mono", fontSize: 20, letterSpacing: 2, color: MUTED, marginTop: 10 }}>{CREATURES[kind]!.name.toUpperCase()}</div>
              </div>
              <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
                <div style={{ fontFamily: "Mono", fontSize: 17, letterSpacing: 1, color: MUTED }}>HOLDER</div>
                <div style={{ fontFamily: "Serif", fontSize: 60, lineHeight: 1.05, color: INK }}>{short(address)}</div>
                <div style={{ fontFamily: "Mono", fontSize: 17, letterSpacing: 1, color: MUTED, marginTop: 18 }}>SKILL VS THE MARKET</div>
                <div style={{ fontFamily: "Serif", fontSize: has ? 124 : 76, lineHeight: 1, color: !has ? MUTED : up ? "#1F6B3A" : "#C4291C" }}>{has ? signedPct(s.skillBps) : "No results yet"}</div>
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
              <div style={{ display: "flex", gap: 26 }}>
                <Field label="CALLS MADE" value={String(s.calls)} />
                <Field label="RESOLVED" value={s.nScored >= s.minScored ? String(s.nScored) : `${s.nScored} of ${s.minScored} needed`} />
                <Field label="TIER" value={TIERS[s.tier] ?? "Unranked"} />
              </div>
              <div style={{ display: "flex", flexShrink: 0, fontFamily: "Mono", fontWeight: 700, fontSize: 20, color: INK }}>fcpst.vercel.app</div>
            </div>
          </div>
        </div>
      ),
      { ...size, fonts: await loadFonts(), headers },
    );
  } catch (e) {
    return fail(e);
  }
}
