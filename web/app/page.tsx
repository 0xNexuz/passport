"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Eyes } from "@/components/Blip";
import { api, day, pct } from "@/components/format";

interface MarketCard { ticker: string; question: string; context: string | null; yesLabel: string | null; category: string; group: string; yesPriceBps: number; endsAt: number }

const STAMPS = [["FREE ENTRY", "#C4291C", -3], ["SCORED VS MARKET", "#3D4FC4", 2], ["NO EDITS · EVER", "#1F6B3A", -2], ["REAL MARKETS", "#6B3FA0", 3], ["ON SOLANA", "#17150F", -1]] as const;
const LAST = "More markets";

export default function Home() {
  const [markets, setMarkets] = useState<MarketCard[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [only, setOnly] = useState<string | null>(null);
  const [stale, setStale] = useState(false);

  useEffect(() => {
    api<{ markets: MarketCard[]; staleSince?: number }>("/api/markets").then((d) => { setMarkets(d.markets); setStale(!!d.staleSince); }).catch((e) => setError(e.message));
  }, []);

  // Sections, biggest first, with the catch-all last. Inside a section: soonest first, and one match's questions together.
  const groups = useMemo(() => {
    const by = new Map<string, MarketCard[]>();
    for (const m of markets ?? []) by.set(m.group, [...(by.get(m.group) ?? []), m]);
    return [...by.entries()]
      .map(([name, list]) => ({ name, list: [...list].sort((a, b) => a.endsAt - b.endsAt || (a.context ?? "").localeCompare(b.context ?? "")) }))
      .sort((a, b) => Number(a.name === LAST) - Number(b.name === LAST) || b.list.length - a.list.length || a.name.localeCompare(b.name));
  }, [markets]);
  const shown = only && groups.some((g) => g.name === only) ? groups.filter((g) => g.name === only) : groups;

  return (
    <>
      <header className="hero">
        <h1 className="rise">Prove you can call it<br /><em>before you bet a cent.</em></h1>
        <p className="rise" style={{ animationDelay: ".12s" }}>
          Predict real markets for free. Every call is stamped on Solana and scored against the market&apos;s own price. Your passport shows whether you beat it.
        </p>
        <div className="cta rise" style={{ animationDelay: ".22s" }}>
          <a href="#markets" className="btn dark">Make your first call →</a>
          <Link href="/how" className="btn ghost">How scoring works</Link>
        </div>
      </header>

      <div className="band" aria-hidden="true">
        <div>{[0, 1, 2, 3].flatMap((k) => STAMPS.map(([t, c, r]) => (<span key={`${k}${t}`} style={{ color: c, transform: `rotate(${r}deg)` }}>{t}</span>)))}</div>
      </div>

      <section id="markets" className="section">
        <div className="mono">Real Kalshi markets · live prices</div>
        <h2 className="display">Open markets <em>right now</em></h2>
        {error ? <div className="notice err" role="alert">{error}</div> : null}
        {stale ? <div className="notice" style={{ marginBottom: 14 }}>The market source is slow to answer, so this list is a few minutes old. Each price is re-read when you open a market.</div> : null}
        {!markets && !error ? <div className="cards" aria-busy="true">{[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="skeleton" />)}</div> : null}
        {markets && markets.length === 0 ? <div className="notice">No markets pass the quality filter right now. More open through the day, so check back in an hour.</div> : null}

        {groups.length > 1 ? (
          <div className="filters" role="group" aria-label="Show one kind of market">
            <button type="button" className="filter" aria-pressed={only === null} onClick={() => setOnly(null)}>All <span>{markets!.length}</span></button>
            {groups.map((g) => (
              <button key={g.name} type="button" className="filter" aria-pressed={only === g.name} onClick={() => setOnly(only === g.name ? null : g.name)}>{g.name} <span>{g.list.length}</span></button>
            ))}
          </div>
        ) : null}

        {shown.map((g) => (
          <section key={g.name} className="group" aria-labelledby={`g-${g.name}`}>
            <h3 id={`g-${g.name}`} className="group-h"><span className="serif">{g.name}</span><span className="mono">{g.list.length} {g.list.length === 1 ? "market" : "markets"}</span></h3>
            <div className="cards">
              {g.list.map((m) => (
                <Link key={m.ticker} href={`/predict/${encodeURIComponent(m.ticker)}`} className="card">
                  <div className="mono" style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><span>{m.context ?? m.category}</span><span style={{ flex: "none" }}>Ends {day(m.endsAt)}</span></div>
                  <div className="q">{m.question}</div>
                  {m.yesLabel && m.yesLabel !== m.question ? <div className="muted" style={{ fontSize: 13, marginTop: -8 }}>Yes means: {m.yesLabel}</div> : null}
                  <div style={{ marginTop: "auto" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }} className="muted"><span>Market says</span><span style={{ fontFamily: "var(--mono)", color: "var(--ink)" }}>{pct(m.yesPriceBps)}</span></div>
                    <div className="bar" style={{ marginTop: 8 }}><i style={{ width: `${m.yesPriceBps / 100}%` }} /></div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontWeight: 500, fontSize: 15 }}><span>What do you say?</span><span className="go" aria-hidden="true">→</span></div>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </section>

      <section className="peek">
        <h2>Go on,<br />make a call.</h2>
        <a href="#markets" className="btn dark" style={{ marginTop: 22 }}>Pick a market →</a>
        <Eyes />
      </section>
    </>
  );
}
