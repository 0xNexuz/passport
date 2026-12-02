"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CREATURES, Face as CreatureFace, creatureFor } from "@/components/Blip";
import { api, short, signedPct } from "@/components/format";
import { useForecaster } from "@/components/useForecaster";

interface Row { address: string; nScored: number; skillBps: number; tier: number; calls: number }
interface BoardData { minScored: number; ranked: Row[]; warming: Row[]; passports: number }

function Face({ address }: { address: string }) {
  return <CreatureFace color={CREATURES[creatureFor(address)]!.body} />;
}

export default function Board() {
  const me = useForecaster();
  const [data, setData] = useState<BoardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const load = () => api<BoardData>("/api/board").then((d) => alive && setData(d)).catch((e) => alive && setError(e.message));
    load();
    // Opening the board also records any results that have come in, for everyone.
    api<{ resolved: number; scored: number }>("/api/settle", { method: "POST" }).then((r) => { if (alive && r.resolved + r.scored > 0) load(); }).catch(() => null);
    const t = setInterval(load, 60_000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  return (
    <>
      <header style={{ padding: "56px 0 28px" }}>
        <div className="mono">04 · You vs others</div>
        <h1 className="serif rise" style={{ margin: "12px 0 0", fontSize: "clamp(44px,7vw,88px)", lineHeight: 0.98, letterSpacing: "-.02em" }}>The board. <em>Who beats the market?</em></h1>
        <div className="ink-stamp stamp" style={{ ["--r" as string]: "-7deg", marginTop: 18, animationDelay: ".4s" }}>EARLY RESULTS</div>
        <p className="muted rise" style={{ margin: "20px 0 0", maxWidth: 620, fontSize: 17, animationDelay: ".1s" }}>
          Ranked by skill against the market, not by wins. Only passports with {data?.minScored ?? 10} or more resolved calls appear, because small samples are mostly luck.
        </p>
      </header>

      {error ? <div className="notice err" role="alert">{error}</div> : null}
      {!data && !error ? <div className="skeleton" style={{ minHeight: 300 }} aria-busy="true" /> : null}

      {data ? (
        <>
          <section className="board">
            {data.ranked.length === 0 ? (
              <div style={{ padding: "56px 28px", textAlign: "center" }}>
                <div className="serif" style={{ fontSize: 40, lineHeight: 1.05 }}>Nobody is ranked yet. <em>That&apos;s honest.</em></div>
                <p className="muted" style={{ margin: "14px auto 0", maxWidth: 480 }}>No passport has {data.minScored} resolved calls. Until then, ranking anyone would only be ranking luck.</p>
                <Link href="/" className="btn dark" style={{ marginTop: 22 }}>Make a call →</Link>
              </div>
            ) : (
              <>
                <div className="row head"><span>Rank</span><span>Holder</span><span>Skill vs the market</span><span className="wide" style={{ textAlign: "right" }}>Resolved</span></div>
                {data.ranked.map((r, i) => {
                  const up = r.skillBps >= 0;
                  const w = Math.min(50, Math.abs(r.skillBps) / 100);
                  const ink = up ? "var(--green)" : "var(--red)";
                  return (
                    <Link key={r.address} href={`/passport/${r.address}`} className={`row${me.address === r.address ? " me" : ""}`}>
                      <span className="mono" style={{ fontSize: 13 }}>#{i + 1}</span>
                      <span style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}><Face address={r.address} /><span style={{ fontFamily: "var(--mono)", fontSize: 14 }}>{short(r.address)}</span>{me.address === r.address ? <span style={{ fontFamily: "var(--hand)", fontSize: 22, color: "#2B3FA8" }}>that&apos;s you</span> : null}</span>
                      <span style={{ display: "flex", alignItems: "center", gap: 14 }}>
                        <span className="skill" style={{ color: ink }}>{signedPct(r.skillBps)}</span>
                        <span className="meter wide" style={{ flex: 1, marginTop: 0 }}><i style={{ background: ink, left: up ? "50%" : `${50 - w}%`, width: `${w}%`, transformOrigin: up ? "left" : "right" }} /></span>
                      </span>
                      <span className="mono wide" style={{ textAlign: "right", fontSize: 13 }}>{r.nScored} calls</span>
                    </Link>
                  );
                })}
              </>
            )}
          </section>

          <section className="section" style={{ paddingTop: 36 }}>
            <h2 className="serif" style={{ margin: 0, fontSize: 34 }}>Warming up <em>(not ranked yet)</em></h2>
            {data.warming.length === 0 ? <p className="muted">No passports yet. Yours could be the first.</p> : null}
            <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 14 }}>
              {data.warming.map((r) => (
                <Link key={r.address} href={`/passport/${r.address}`} className="card" style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 16, borderStyle: "dashed", borderColor: "#8C8676", padding: "16px 22px", borderRadius: 22 }}>
                  <Face address={r.address} />
                  <span style={{ fontFamily: "var(--mono)", fontSize: 14 }}>{short(r.address)}</span>
                  <span className="muted" style={{ fontSize: 14 }}>{r.calls} {r.calls === 1 ? "call" : "calls"} made</span>
                  <span style={{ flex: "1 1 180px", display: "flex", alignItems: "center", gap: 12 }}>
                    <span className="bar" style={{ flex: 1, height: 10 }}><i style={{ width: `${Math.min(100, (r.nScored / data.minScored) * 100)}%` }} /></span>
                    <span className="mono">{r.nScored} / {data.minScored} resolved</span>
                  </span>
                </Link>
              ))}
            </div>
          </section>

          <section className="steps" style={{ marginTop: 36 }}>
            <div className="notice"><div className="mono" style={{ color: "var(--red)" }}>Rule 1</div><p style={{ margin: "8px 0 0" }}>The big number is your skill against the market. Rank comes second.</p></div>
            <div className="notice"><div className="mono" style={{ color: "var(--red)" }}>Rule 2</div><p style={{ margin: "8px 0 0" }}>You need {data.minScored} resolved calls to appear. Fewer than that is mostly luck.</p></div>
            <div className="notice"><div className="mono" style={{ color: "var(--red)" }}>Known limits</div><p style={{ margin: "8px 0 0" }}>One person can hold several passports, and calls are public, so they can be copied. We say so openly.</p></div>
          </section>
        </>
      ) : null}
    </>
  );
}
