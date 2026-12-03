"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Eyes } from "@/components/Blip";
import { api, day, pct } from "@/components/format";

interface MarketCard { ticker: string; question: string; context: string | null; yesLabel: string | null; category: string; group: string; yesPriceBps: number; endsAt: number }

const STAMPS = [["FREE ENTRY", "#C4291C", -3], ["SCORED VS MARKET", "#3D4FC4", 2], ["NO EDITS · EVER", "#1F6B3A", -2], ["REAL MARKETS", "#6B3FA0", 3], ["ON SOLANA", "#17150F", -1]] as const;
const LAST = "More markets";

// What early testers said, in their own words, as shown in the testers film (public/testers.mp4).
const TESTERS = [
  { quote: "you cooked bro", name: "Praise", handle: "Praise_prodigy", tint: "#B4DDBE" },
  { quote: "niceee", name: "Kelly", handle: "Kellycryptos", tint: "#F8B79A" },
  { quote: "straightforward", name: "Top Boy", handle: "TimiofNursing_", tint: "#A6E0E4" },
  { quote: "this is really sick", name: "Mate", handle: "wallstreetship", tint: "#D3BBF0" },
  { quote: "As a new user I understood most of this.", name: "Big P", handle: "princesunk", tint: "#F9E596" },
  { quote: null, note: "Tested it on a tablet and sent us a list of fixes.", name: "Mojeeb Titilayo", handle: "MojeebMotion", tint: "#B9C2FA" },
] as const;

const FAQ: Array<[string, string]> = [
  ["Does it cost anything?", "No. There is nothing to deposit and no real money at stake. It is practice, running on Solana's test network."],
  ["Do I need a crypto wallet?", "No. Sign in with an email and a wallet is made for you in the background. If you already use Phantom or Solflare, you can sign in with that instead."],
  ["How am I scored?", "Against the market. Each call is compared with the market's own price at the moment you made it. Closer to what happened than the market was means you gain; copying the market scores exactly zero."],
  ["Can I change or delete a call?", "No. One call per market, and it is permanent. That is what makes a passport worth trusting."],
  ["When do I get a tier?", "After 10 of your calls have resolved. Before that your score still shows, but you are not ranked, because a handful of results is mostly luck."],
];

export default function Home() {
  const [markets, setMarkets] = useState<MarketCard[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [only, setOnly] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [counts, setCounts] = useState<{ passports: number; calls: number } | null>(null);

  useEffect(() => {
    api<{ markets: MarketCard[]; staleSince?: number }>("/api/markets").then((d) => { setMarkets(d.markets); setStale(!!d.staleSince); }).catch((e) => setError(e.message));
  }, []);

  // Live numbers for the testers section, straight from the chain. If they cannot be read, the line simply omits them.
  useEffect(() => {
    api<{ passports: number; ranked: Array<{ calls: number }>; warming: Array<{ calls: number }> }>("/api/board")
      .then((b) => setCounts({ passports: b.passports, calls: [...b.ranked, ...b.warming].reduce((n, r) => n + r.calls, 0) }))
      .catch(() => null);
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

      <section className="section" aria-labelledby="said">
        <div className="mono">Early testers{counts ? ` · ${counts.passports} passports · ${counts.calls} calls stamped so far` : ""}</div>
        <h2 id="said" className="display">We said prove it. <em>They did.</em></h2>
        <div className="proof">
          <video className="film" controls playsInline preload="none" poster="/testers-poster.jpg" aria-label="A short film of what early testers said">
            <source src="/testers.mp4" type="video/mp4" />
          </video>
          <div className="quotes">
            {TESTERS.map((t) => (
              <figure key={t.handle} className="quote" style={{ background: t.tint }}>
                <blockquote className="serif">{t.quote ? <>&ldquo;{t.quote}&rdquo;</> : t.note}</blockquote>
                <figcaption><strong>{t.name}</strong> <span className="mono">@{t.handle} on X</span></figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="faq">
        <div className="mono">Quick answers</div>
        <h2 id="faq" className="display">Before you <em>make a call</em></h2>
        <div className="faq">
          {FAQ.map(([q, a]) => (
            <details key={q}>
              <summary><span className="serif">{q}</span><span className="go" aria-hidden="true">+</span></summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
        <p className="muted" style={{ marginTop: 14 }}>More on the score, the bar and the tiers on the <Link href="/how">How it works</Link> page.</p>
      </section>

      <section className="peek">
        <h2>Go on,<br />make a call.</h2>
        <a href="#markets" className="btn dark" style={{ marginTop: 22 }}>Pick a market →</a>
        <Eyes />
      </section>
    </>
  );
}
