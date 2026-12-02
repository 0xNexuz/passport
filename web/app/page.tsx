"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Blip } from "@/components/Blip";
import { api, day, pct } from "@/components/format";

interface MarketCard { ticker: string; question: string; context: string | null; yesLabel: string | null; category: string; yesPriceBps: number; endsAt: number }

const STAMPS = [["FREE ENTRY", "#C4291C", -3], ["SCORED VS MARKET", "#3D4FC4", 2], ["NO EDITS · EVER", "#1F6B3A", -2], ["REAL MARKETS", "#6B3FA0", 3], ["ON SOLANA", "#17150F", -1]] as const;

export default function Home() {
  const [markets, setMarkets] = useState<MarketCard[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [look, setLook] = useState({ x: 0, y: 0 });

  useEffect(() => {
    api<{ markets: MarketCard[] }>("/api/markets").then((d) => setMarkets(d.markets)).catch((e) => setError(e.message));
  }, []);

  const pupil = { transform: `translate3d(${(look.x * 22).toFixed(1)}px, ${(look.y * 14).toFixed(1)}px, 0)` };

  return (
    <>
      <header className="hero">
        <h1 className="rise">Prove you can call it<br /><em>before you bet a cent.</em></h1>
        <p className="rise" style={{ animationDelay: ".12s" }}>
          Predict real markets for free. Every call is stamped on Solana and scored against the market&apos;s own price. Your passport shows whether you beat it.
        </p>
        <div className="cta rise" style={{ animationDelay: ".22s" }}>
          <a href="#markets" className="btn dark">Make your first call →</a>
          <a href="#how" className="btn ghost">How scoring works</a>
        </div>
      </header>

      <section className="stage" aria-label="How a call looks">
        <div className="col">
          <div className="fcard glass float" style={{ ["--r" as string]: "-6deg" }}>
            <div className="mono">The market says</div><div className="big">12.5%</div>
            <div className="muted" style={{ fontSize: 14 }}>A real market&apos;s price</div>
          </div>
          <div className="chip glass float" style={{ ["--r" as string]: "3deg", animationDelay: "2s", alignSelf: "flex-end" }}>
            <span className="go" aria-hidden="true" style={{ borderRadius: 10, fontFamily: "var(--mono)", fontWeight: 700 }}>0</span>dollars needed to start
          </div>
        </div>
        <div className="grid-paper">
          <div className="mono" style={{ position: "absolute", left: 8, top: 6, fontSize: 10 }}>01 · Blip, keeper of records</div>
          <div className="glitch"><div className="float" style={{ animationDuration: "7s" }}><Blip size={300} label="Blip, a sleepy pixel creature and the passport mascot" /></div></div>
          <div className="ring" aria-hidden="true">
            <svg viewBox="0 0 120 120" width="108" height="108">
              <defs><path id="ring" d="M60 14 a46 46 0 1 1 -0.01 0" /></defs>
              <text fontFamily="Space Mono, monospace" fontSize="9.5" fontWeight="700" fill="#17150F"><textPath href="#ring" textLength="284" lengthAdjust="spacing">YOU VS THE MARKET · EVERY CALL STAMPED · </textPath></text>
              <path d="M60 44 L63.5 56.5 L76 60 L63.5 63.5 L60 76 L56.5 63.5 L44 60 L56.5 56.5 Z" fill="#17150F" />
            </svg>
          </div>
          <div className="ink-stamp stamp" style={{ position: "absolute", right: -14, top: 26, animationDelay: ".6s" }}>NO STAKE REQUIRED</div>
        </div>
        <div className="col">
          <div className="fcard glass float" style={{ ["--r" as string]: "5deg", animationDelay: "1.2s" }}>
            <div className="mono">You say</div><div className="big" style={{ color: "var(--blue)" }}>9%</div>
            <div className="muted" style={{ fontSize: 14 }}>Stamped on-chain. No edits, ever.</div>
          </div>
          <div className="chip glass float" style={{ ["--r" as string]: "-3deg", animationDelay: "3s", alignSelf: "flex-start" }}>One passport, yours for good</div>
        </div>
      </section>

      <div className="band" aria-hidden="true">
        <div>{[0, 1, 2, 3].flatMap((k) => STAMPS.map(([t, c, r]) => (<span key={`${k}${t}`} style={{ color: c, transform: `rotate(${r}deg)` }}>{t}</span>)))}</div>
      </div>

      <section id="how" className="section">
        <div className="mono">02 · How it works</div>
        <h2 className="h-sans">Scored against <span style={{ color: "#6F6A60" }}>the</span> market<br />so <span className="dot" aria-hidden="true"><i style={{ height: ".26em" }} /><i style={{ height: ".44em" }} /><i style={{ height: ".32em" }} /></span> luck can&apos;t hide.</h2>
        <div className="steps">
          {[
            ["A · Call it", "Pick a market,", "set your number.", "Drag one slider to say how likely you think it is. It costs nothing and needs no deposit."],
            ["B · It gets stamped", "Locked next to", "the market's price.", "Your call and the market's price at that moment are written to Solana together. Nobody can change either, including you."],
            ["C · You vs the market", "Beat it", "and it shows.", "When the market resolves, you are scored against that price. Copying the market scores exactly zero."],
          ].map(([k, a, b, body]) => (
            <div className="card lift" key={k}>
              <div className="mono" style={{ color: "var(--red)" }}>{k}</div>
              <h3 className="serif" style={{ margin: 0, fontSize: 30, lineHeight: 1.1 }}>{a} <em>{b}</em></h3>
              <p className="muted" style={{ margin: 0, fontSize: 15 }}>{body}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="markets" className="section">
        <div className="mono">03 · Real Kalshi markets · live prices</div>
        <h2 className="display">Open markets <em>right now</em></h2>
        {error ? <div className="notice err" role="alert">{error}</div> : null}
        {!markets && !error ? <div className="cards" aria-busy="true">{[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="skeleton" />)}</div> : null}
        {markets && markets.length === 0 ? <div className="notice">No markets pass the quality filter right now. More open through the day, so check back in an hour.</div> : null}
        {markets && markets.length > 0 ? (
          <div className="cards">
            {markets.map((m) => (
              <Link key={m.ticker} href={`/predict/${encodeURIComponent(m.ticker)}`} className="card">
                <div className="mono" style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><span>{m.category}</span><span>Ends {day(m.endsAt)}</span></div>
                {m.context ? <div style={{ fontSize: 14, fontWeight: 600, marginBottom: -8 }}>{m.context}</div> : null}
                <div className="q">{m.question}</div>
                {m.yesLabel ? <div className="muted" style={{ fontSize: 13, marginTop: -8 }}>Yes means: {m.yesLabel}</div> : null}
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }} className="muted"><span>Market says</span><span style={{ fontFamily: "var(--mono)", color: "var(--ink)" }}>{pct(m.yesPriceBps)}</span></div>
                  <div className="bar" style={{ marginTop: 8 }}><i style={{ width: `${m.yesPriceBps / 100}%` }} /></div>
                </div>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontWeight: 500, fontSize: 15 }}><span>What do you say?</span><span className="go" aria-hidden="true">→</span></div>
              </Link>
            ))}
          </div>
        ) : null}
      </section>

      <section
        className="peek"
        onMouseMove={(e) => {
          const b = e.currentTarget.getBoundingClientRect();
          const clamp = (v: number) => Math.max(-1, Math.min(1, v));
          setLook({ x: clamp(((e.clientX - b.left) / b.width - 0.5) * 2), y: clamp(((e.clientY - b.top) / b.height - 0.75) * 2) });
        }}
        onMouseLeave={() => setLook({ x: 0, y: 0 })}
      >
        <h2>Go on,<br />make a call.</h2>
        <a href="#markets" className="btn dark" style={{ marginTop: 22 }}>Pick a market →</a>
        <div className="eyes" aria-hidden="true"><div className="eye"><i style={pupil} /></div><div className="eye"><i style={pupil} /></div></div>
      </section>
    </>
  );
}
