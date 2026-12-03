"use client";

import Link from "next/link";
import { use, useEffect, useRef, useState } from "react";
import { api, day, pct } from "@/components/format";
import { useForecaster } from "@/components/useForecaster";

interface MarketDetail { ticker: string; question: string; context: string | null; yesLabel: string | null; rule: string | null; category: string; yesPriceBps: number | null; endsAt: number; predictable: boolean; reason: string | null }

const REASONS: Record<string, string> = {
  "not-open": "This market is closed.",
  "closes-too-soon": "This market ends too soon to take new calls.",
  "closes-too-late": "This market ends too far in the future for now.",
  "event-started-or-imminent": "The event has started or is about to, so calls are closed.",
  "illiquid": "Too little trading on this market for its price to be a fair benchmark.",
  "no-reliable-price": "This market has no reliable price right now.",
  "price-out-of-range": "The market is already nearly certain, so it cannot be scored fairly.",
  "spread-too-wide": "The market's price is too uncertain right now.",
  "combo-market": "Combination markets are not supported.",
};

// The wallet service refuses signatures from a device whose clock is wrong, with a confusing message. Say it plainly.
const expired = (offMin: number) =>
  Math.abs(offMin) >= 1
    ? `Your device's clock is about ${Math.abs(offMin)} minute${Math.abs(offMin) === 1 ? "" : "s"} ${offMin > 0 ? "ahead" : "behind"}, so your signature was refused. Turn on "Set time automatically" in your device's date and time settings, then try again. Nothing was stamped.`
    : "The wallet service timed out before it could sign. Nothing was stamped. Please try again.";

export default function Predict({ params }: { params: Promise<{ ticker: string }> }) {
  const { ticker } = use(params);
  const me = useForecaster();
  const [market, setMarket] = useState<MarketDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [prob, setProb] = useState(50);
  const [touched, setTouched] = useState(false);
  const [busy, setBusyState] = useState<string | null>(null);
  const busyRef = useRef<string | null>(null);
  const setBusy = (v: string | null) => { busyRef.current = v ?? busyRef.current; setBusyState(v); };
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ signature: string; marketPriceBps: number } | null>(null);

  useEffect(() => {
    api<MarketDetail>(`/api/market?ticker=${encodeURIComponent(decodeURIComponent(ticker))}`)
      .then((m) => { setMarket(m); if (m.yesPriceBps !== null) setProb(Math.min(99, Math.max(1, Math.round(m.yesPriceBps / 100)))); })
      .catch((e) => setLoadError(e.message));
  }, [ticker]);

  if (loadError) return <div className="predict"><div className="notice err" role="alert">{loadError}</div><Link href="/" className="btn ghost">Back to markets</Link></div>;
  if (!market) return <div className="predict" aria-busy="true"><div className="skeleton" style={{ minHeight: 420 }} /></div>;

  const m = (market.yesPriceBps ?? 5000) / 100;
  const pts = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}`;
  const ifYes = ((1 - m / 100) ** 2 - (1 - prob / 100) ** 2) * 100;
  const ifNo = ((m / 100) ** 2 - (prob / 100) ** 2) * 100;
  const gap = prob - m;
  const stance = gap > 1 ? ["You think this is more likely than the market does.", "#E3E7FC"] : gap < -1 ? ["You think this is less likely than the market does.", "#FBE4E0"] : ["About the same as the market. This scores close to zero either way.", "#EEE9DC"];
  const color = (v: number) => (v > 0.05 ? "var(--green)" : v < -0.05 ? "var(--red)" : "var(--muted)");

  async function commit() {
    setError(null);
    if (!me.authenticated) { me.login(); return; }
    if (!me.address) { setError("Your wallet is still being prepared. Give it a few seconds and try again."); return; }
    let offMin = 0;
    try {
      setBusy("Reading the market's price…");
      const token = await me.token();
      const prepared = await api<{ transaction: string; marketPriceBps: number; serverTime?: number }>("/api/commit", {
        method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ ticker: market!.ticker, prob, user: me.address }),
      });
      offMin = prepared.serverTime ? Math.round((Date.now() - prepared.serverTime) / 60_000) : 0;
      setBusy("Waiting for your signature…");
      const signed = await me.sign(prepared.transaction);
      setBusy("Stamping it on Solana…");
      const sent = await api<{ signature: string }>("/api/submit", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ transaction: signed }),
      });
      setDone({ signature: sent.signature, marketPriceBps: prepared.marketPriceBps });
    } catch (e) {
      const msg = e instanceof Error && e.message ? e.message : "Something went wrong. Please try again.";
      console.error("stamp failed at:", busyRef.current, e); // the step it failed at, for support
      const atWallet = busyRef.current === "Waiting for your signature…";
      setError(
        /privy-request-expiry|request has expired/i.test(msg) ? expired(offMin)
          : atWallet && /reject|denied|cancel|declin/i.test(msg)
            ? me.external
              ? "Your wallet did not approve the call, so nothing was stamped. If the wallet showed a network warning you could not get past, turn on Testnet Mode in the wallet and sign in again, or sign in with email instead."
              : "You closed the request, so nothing was stamped. Tap the button to try again."
          : atWallet ? `Your wallet did not sign the call, so nothing was stamped. It said: "${msg.slice(0, 200)}". If this keeps happening, sign in with email instead.`
          : msg,
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="predict">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <Link href="/" className="btn ghost" aria-label="Back to markets" style={{ minHeight: 44, padding: "0 16px" }}>←</Link>
        <div className="mono">{market.category} · Ends {day(market.endsAt)}</div>
      </div>
      {market.context ? <div style={{ fontWeight: 600, marginBottom: -10 }}>{market.context}</div> : null}
      <h1>{market.question}</h1>
      {market.yesLabel ? <p className="muted" style={{ margin: "-8px 0 0", fontSize: 14 }}>Yes means: {market.yesLabel}</p> : null}
      {market.rule ? <details className="muted" style={{ fontSize: 13 }}><summary style={{ cursor: "pointer", minHeight: 32 }}>The exact rule</summary><p style={{ margin: "6px 0 0" }}>{market.rule}</p></details> : null}

      {!market.predictable ? (
        <div className="notice">{REASONS[market.reason ?? ""] ?? "This market cannot take calls right now."} <Link href="/">See open markets</Link>.</div>
      ) : (
        <>
          <div className="panel">
            <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between" }}>
              <div><div className="mono">You say</div><div className="you">{prob}%</div></div>
              <div style={{ textAlign: "right", paddingBottom: 8 }}><div className="mono">Market says</div><div className="serif" style={{ fontSize: 34, lineHeight: 1 }}>{pct(market.yesPriceBps!)}</div></div>
            </div>
            <div className="track">
              <div className="mkt" aria-hidden="true" style={{ left: `${m}%` }}>MKT<i /></div>
              <label htmlFor="prob" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>Your chance that this happens, in percent</label>
              <input id="prob" className="range" type="range" min={1} max={99} step={1} value={prob} disabled={!!busy || !!done}
                onChange={(e) => { setProb(Number(e.target.value)); setTouched(true); }} />
              <div className="mono" style={{ display: "flex", justifyContent: "space-between" }}><span>No way</span><span>Coin flip</span><span>Certain</span></div>
            </div>
            <div className="stance" style={{ background: stance[1] }}>{touched ? stance[0] : "Drag the slider to the chance you believe."}</div>
          </div>

          <div className="two">
            <div className="mini"><span className="muted" style={{ fontSize: 13 }}>If it happens</span><b style={{ color: color(ifYes) }}>{pts(ifYes)}</b></div>
            <div className="mini"><span className="muted" style={{ fontSize: 13 }}>If it doesn&apos;t</span><b style={{ color: color(ifNo) }}>{pts(ifNo)}</b></div>
          </div>
          <p className="muted" style={{ margin: "-8px 0 0", fontSize: 13 }}>Points against the market. Plus means you beat its price, minus means it beat you. The price is re-read at the moment you stamp.</p>

          {error ? <div className="notice err" role="alert">{error}</div> : null}
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>This is permanent. One call per market, and it can never be edited. It is free and no money is at stake.</p>
          <button type="button" className="btn dark big" onClick={commit} disabled={!!busy || !me.ready} aria-busy={!!busy}>
            {busy ?? (me.authenticated ? `Stamp my call at ${prob}%` : "Sign in to stamp your call")}
          </button>
        </>
      )}

      {done ? (
        <div className="done" role="status">
          <div className="ink-stamp stamp" style={{ ["--r" as string]: "-8deg", borderWidth: 4, padding: "16px 22px" }}>
            <div style={{ fontSize: 26 }}>COMMITTED</div>
            <div>YOU {prob}% · MARKET {pct(done.marketPriceBps)}</div>
          </div>
          <p className="serif" style={{ margin: 0, fontSize: 30, lineHeight: 1.12 }}>Stamped on Solana.<br /><em>Now we wait for the result.</em></p>
          <Link href="/passport" className="btn dark">See it in your passport</Link>
          <a className="muted" style={{ fontSize: 13 }} href={`https://explorer.solana.com/tx/${done.signature}?cluster=devnet`} target="_blank" rel="noreferrer">View the on-chain record</a>
          <Link href="/" className="muted" style={{ fontSize: 14 }}>Make another call</Link>
        </div>
      ) : null}
    </div>
  );
}
