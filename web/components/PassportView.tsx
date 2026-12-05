"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Blip, CREATURES, creatureFor } from "./Blip";
import { TIERS } from "./creatures";
import { api, day, pct, short, signedPct } from "./format";

interface Entry { ticker: string | null; question: string; endsAt: number | null; probBps: number; marketPriceBps: number; committedAt: number; outcome: "yes" | "no" | null; scored: boolean }
interface PassportData { tierBps: [number, number, number]; address: string; exists: boolean; nScored: number; skillBps: number; tier: number; minScored: number; entries: Entry[] }

const INKS = ["#C4291C", "#3D4FC4", "#1F6B3A", "#6B3FA0", "#17150F"];
const TILTS = [-3, 2, 1.5, -2, 2.5];

export function PassportView({ address, mine, sharedKind = null }: { address: string; mine: boolean; sharedKind?: number | null }) {
  const [data, setData] = useState<PassportData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [kind, setKind] = useState(() => sharedKind ?? creatureFor(address));
  const card = useRef<File | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = () => api<PassportData>(`/api/passport?address=${address}`).then((d) => { if (alive) setData(d); return d; }).catch((e) => { if (alive) setError(e.message); return null; });
    // Results arrive on their own: when a call's market has ended, ask the server to record the result and score it.
    const tick = async () => {
      const d = await load();
      const due = d?.entries.some((e) => !e.scored && (e.outcome !== null || e.endsAt === null || e.endsAt < Date.now()));
      if (!due || !alive) return;
      const r = await api<{ resolved: number; scored: number }>("/api/settle", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address }) }).catch(() => null);
      if (alive && r && r.resolved + r.scored > 0) await load();
    };
    tick();
    const t = setInterval(tick, 60_000);
    return () => { alive = false; clearInterval(t); };
  }, [address]);

  useEffect(() => {
    if (!mine) return;
    try { const saved = Number(localStorage.getItem(`fp-creature-${address}`)); if (Number.isInteger(saved) && saved >= 0 && saved < CREATURES.length && localStorage.getItem(`fp-creature-${address}`) !== null) setKind(saved); } catch { /* storage unavailable */ }
  }, [address, mine]);

  function choose(i: number) {
    setKind(i);
    try { localStorage.setItem(`fp-creature-${address}`, String(i)); } catch { /* storage unavailable */ }
  }
  // The picture is fetched ahead of time: browsers only open the share sheet straight after a tap, with no waiting in between.
  const cardUrl = `/api/card?address=${address}&c=${kind}`;
  const stamp = data ? `${data.entries.length}-${data.nScored}-${data.skillBps}` : null;
  useEffect(() => {
    if (!stamp) return;
    card.current = null;
    const ctl = new AbortController();
    const t = setTimeout(() => {
      fetch(cardUrl, { signal: ctl.signal })
        .then((r) => (r.ok ? r.blob() : null))
        .then((b) => { if (b) card.current = new File([b], "forecaster-passport.png", { type: "image/png" }); })
        .catch(() => { /* sharing falls back to the link */ });
    }, 500);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [cardUrl, stamp]);

  async function share() {
    const url = `${location.origin}/passport/${address}?c=${kind}`;
    const title = mine ? "My Forecaster Passport" : "A Forecaster Passport";
    const text = mine ? "My Forecaster Passport: every call stamped on Solana and scored against the market." : "A Forecaster Passport: every call stamped on Solana and scored against the market.";
    try {
      const file = card.current;
      if (file && navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title, text: `${text} ${url}` });
      else if (navigator.share) await navigator.share({ title, text, url });
      else { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    } catch { /* cancelled */ }
  }

  if (error) return <div className="notice err" role="alert" style={{ marginTop: 28 }}>{error}</div>;
  if (!data) return <div className="skeleton" style={{ minHeight: 520, marginTop: 28 }} aria-busy="true" />;

  const waiting = data.entries.filter((e) => !e.scored).length;
  const skillW = Math.min(50, Math.abs(data.skillBps) / 100);
  const up = data.skillBps >= 0;

  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12, marginTop: 28 }}>
        <div className="mono">{mine ? "Your passport" : `Passport of ${short(address)}`}</div>
        <div className="pass-actions" style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <Link href="/" className="btn ghost">Make {mine ? "another" : "your own"} call</Link>
          <a className="btn ghost" href={`${cardUrl}&dl=1`} download="forecaster-passport.png">Save image</a>
          <button type="button" className="btn dark" onClick={share}>{copied ? "Link copied" : "Share this passport"}</button>
        </div>
      </div>

      <div className="booklet">
        <section className="page" style={{ borderRadius: "10px 2px 2px 10px", borderRight: "1px dashed #CFC8B8" }}>
          <div className="mono" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <span>Forecaster Passport · Solana devnet</span>
            <span aria-hidden="true" style={{ width: 120, height: 24, background: "repeating-linear-gradient(90deg,#17150F 0 2px,transparent 2px 5px,#17150F 5px 6px,transparent 6px 9px,#17150F 9px 12px,transparent 12px 14px)" }} />
          </div>
          <div style={{ display: "flex", gap: 20, alignItems: "flex-start", flexWrap: "wrap" }}>
            <div className="photo"><div className="float" style={{ animationDuration: "4s" }}><Blip kind={kind} size={148} label={`${CREATURES[kind]!.name}, this passport's creature`} /></div><div className="mono">{CREATURES[kind]!.name}</div></div>
            <div style={{ flex: "1 1 180px", display: "flex", flexDirection: "column", gap: 10 }}>
              <div className="field"><div className="mono">Holder</div><div className="serif" style={{ fontSize: 30, lineHeight: 1.05 }}>{short(address)}</div></div>
              <div className="two">
                <div className="field"><div className="mono">Calls made</div><div className="ink">{data.entries.length}</div></div>
                <div className="field"><div className="mono">Waiting</div><div className="ink">{waiting}</div></div>
                <div className="field"><div className="mono">Tier</div><div className="ink">{TIERS[data.tier] ?? "Unranked"}</div></div>
                <div className="field"><div className="mono">Resolved</div><div className="ink">{data.nScored >= data.minScored ? data.nScored : `${data.nScored} of ${data.minScored} needed`}</div></div>
              </div>
            </div>
          </div>
          {mine ? (
            <div>
              <div className="mono" style={{ paddingBottom: 6 }}>Pick your creature (saved on this device)</div>
              <div className="picker">{CREATURES.map((c, i) => (<button key={c.name} type="button" className="pick" style={{ background: c.body }} aria-label={`Choose ${c.name}`} aria-pressed={i === kind} onClick={() => choose(i)} />))}</div>
            </div>
          ) : null}
          <div className="notice" style={{ padding: "14px 16px", borderRadius: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
              <div className="mono">Skill vs the market</div>
              <div className="serif" style={{ fontSize: 30, lineHeight: 1, color: data.nScored === 0 ? "var(--muted)" : up ? "var(--green)" : "var(--red)" }}>{data.nScored === 0 ? "No results yet" : signedPct(data.skillBps)}</div>
            </div>
            <div className="meter">{data.nScored > 0 ? <i style={{ background: up ? "var(--green)" : "var(--red)", left: up ? "50%" : `${50 - skillW}%`, width: `${skillW}%`, transformOrigin: up ? "left" : "right" }} /> : null}</div>
            <div className="mono" style={{ display: "flex", justifyContent: "space-between", marginTop: 8, fontSize: 10 }}><span>Market beats you</span><span>Even</span><span>You beat market</span></div>
            <p className="muted" style={{ margin: "10px 0 0", fontSize: 13, lineHeight: 1.45 }}>
              The line in the middle is the market. Tiers start after {data.minScored} resolved calls: Tier 1 from {signedPct(data.tierBps[0])}, Tier 2 from {signedPct(data.tierBps[1])}, Tier 3 from {signedPct(data.tierBps[2])}. <Link href="/how#scoring">How scoring works</Link>
            </p>
          </div>
          <div className="mrz" aria-hidden="true">P&lt;FORECASTER&lt;&lt;{address.slice(0, 20).toUpperCase()}&lt;&lt;&lt;&lt;&lt;&lt;<br />DEVNET&lt;&lt;{String(data.entries.length).padStart(3, "0")}&lt;CALLS&lt;&lt;{String(data.nScored).padStart(3, "0")}&lt;SCORED&lt;&lt;&lt;</div>
        </section>

        <section className="page lined" style={{ borderRadius: "2px 10px 10px 2px" }}>
          <div className="tape" aria-hidden="true">CASE FILE · {waiting} OPEN</div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
            <h1 className="serif" style={{ margin: 0, fontSize: 34 }}>Entries <em>and results</em></h1>
            <div className="mono" style={{ fontSize: 10 }}>Dashed = waiting · Inked = scored</div>
          </div>
          {data.entries.length === 0 ? (
            <div className="notice">{mine ? "No calls yet. Pick a market and make your first one." : "This passport has no calls yet."} <Link href="/">See open markets</Link>.</div>
          ) : (
            <div className="entries">
              {data.entries.map((e, i) => {
                const ink = INKS[i % INKS.length]!;
                const beat = e.outcome ? (e.outcome === "yes" ? (1 - e.marketPriceBps / 1e4) ** 2 - (1 - e.probBps / 1e4) ** 2 : (e.marketPriceBps / 1e4) ** 2 - (e.probBps / 1e4) ** 2) : 0;
                return (
                  <Link key={`${e.ticker}${e.committedAt}`} href={e.ticker ? `/passport/${address}/call/${encodeURIComponent(e.ticker)}` : `/passport/${address}`} aria-label={`Open this call: ${e.question}`} className={`entry stamp${e.scored ? " inked" : ""}`} style={{ color: ink, ["--r" as string]: `${TILTS[i % TILTS.length]}deg`, animationDelay: `${0.3 + i * 0.12}s` }}>
                    <b>{e.question}</b>
                    <div>YOU {pct(e.probBps)} · MARKET {pct(e.marketPriceBps)}</div>
                    {e.outcome ? (
                      <div>RESULT {e.outcome.toUpperCase()} · {beat > 0.00005 ? "YOU BEAT THE MARKET" : beat < -0.00005 ? "THE MARKET BEAT YOU" : "EVEN"}{e.scored ? "" : " · SCORING"}</div>
                    ) : (
                      <div>WAITING{e.endsAt ? ` · ENDS ${day(e.endsAt).toUpperCase()}` : ""}</div>
                    )}
                    <div className="open">OPEN THIS CALL ›</div>
                  </Link>
                );
              })}
            </div>
          )}
          <div className="sticky"><strong>House rule:</strong> copying the market&apos;s number scores exactly zero. Only your own judgment moves the needle.</div>
        </section>
      </div>
      <p className="muted" style={{ fontSize: 13, marginTop: 16 }}>Results are recorded automatically once the market is finalized at its source, which can take a while after the event ends. This page checks every minute while it is open.</p>
    </>
  );
}
