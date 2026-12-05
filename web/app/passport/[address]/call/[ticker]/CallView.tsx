"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, day, pct, short } from "@/components/format";
import { useForecaster } from "@/components/useForecaster";

interface Detail { title: string; context: string | null; yesLabel: string | null; rule: string | null; group: string }
interface Entry { ticker: string | null; question: string; endsAt: number | null; probBps: number; marketPriceBps: number; committedAt: number; outcome: "yes" | "no" | null; scored: boolean; account: string; detail: Detail | null }

interface Tx { signature: string; at: number | null }
const tx = (s: string) => `https://explorer.solana.com/tx/${s}?cluster=devnet`;
const pts = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}`;
const tone = (v: number) => (v > 0.05 ? "var(--green)" : v < -0.05 ? "var(--red)" : "var(--muted)");

export function CallView({ address, ticker }: { address: string; ticker: string }) {
  const me = useForecaster();
  const mine = me.address === address;
  const [entry, setEntry] = useState<Entry | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [txs, setTxs] = useState<{ stamped: Tx | null; scored: Tx | null } | null>(null);

  useEffect(() => {
    api<{ entries: Entry[] }>(`/api/passport?address=${address}`)
      .then((d) => setEntry(d.entries.find((e) => e.ticker === ticker) ?? null))
      .catch((e) => setError(e.message));
    // The transactions are a nice-to-have: the page is complete without them, so a failure here stays quiet.
    api<{ stamped: Tx | null; scored: Tx | null }>(`/api/call?address=${address}&ticker=${encodeURIComponent(ticker)}`).then(setTxs).catch(() => setTxs(null));
  }, [address, ticker]);

  const back = <Link href={`/passport/${address}`} className="btn ghost">Back to {mine ? "my" : "the"} passport</Link>;
  if (error) return <div className="predict call"><div className="notice err" role="alert">{error}</div>{back}</div>;
  if (entry === undefined) return <div className="predict call" aria-busy="true"><div className="skeleton" style={{ minHeight: 420 }} /></div>;
  if (entry === null) return <div className="predict call"><div className="notice">{mine ? "You have" : "This passport has"} no call on that market.</div>{back}</div>;

  const you = entry.probBps / 1e4;
  const mkt = entry.marketPriceBps / 1e4;
  // Points on this one call: how much smaller your error was than the market's. The same sum the program does.
  const ifYes = ((1 - mkt) ** 2 - (1 - you) ** 2) * 100;
  const ifNo = (mkt ** 2 - you ** 2) * 100;
  const got = entry.outcome === "yes" ? ifYes : entry.outcome === "no" ? ifNo : null;
  const who = mine ? "You" : "This forecaster";
  const d = entry.detail;
  const gap = entry.probBps - entry.marketPriceBps;

  return (
    <div className="predict call">
      <div>
        <div className="mono">{d ? d.group : "Market"} · {mine ? "your call" : `call by ${short(address)}`}</div>
        {d?.context && <div className="muted" style={{ marginTop: 6 }}>{d.context}</div>}
        <h1 style={{ marginTop: 6 }}>{d ? d.title : entry.question}</h1>
        {d?.yesLabel && !d.title.includes(d.yesLabel) && <div className="muted" style={{ marginTop: 6 }}>Yes means: {d.yesLabel}</div>}
      </div>

      <div className="two">
        <div className="mini"><div className="mono">{who} said</div><div className="big" style={{ color: "var(--blue)" }}>{pct(entry.probBps)}</div></div>
        <div className="mini"><div className="mono">The market said</div><div className="big">{pct(entry.marketPriceBps)}</div></div>
      </div>
      <div className="stance" style={{ background: gap > 100 ? "#E3E7FC" : gap < -100 ? "#FBE4E0" : "#EEE9DC", marginTop: 0 }}>
        {gap > 100 ? `${who} thought this was more likely than the market did.` : gap < -100 ? `${who} thought this was less likely than the market did.` : "About the same as the market. This scores close to zero either way."}
      </div>

      {entry.outcome ? (
        <div className="verdict" role="status" style={{ background: got! > 0.05 ? "#DFF1E4" : got! < -0.05 ? "#FBE4E0" : "#EEE9DC" }}>
          <div className="mono">Result: {entry.outcome}</div>
          {got! > 0.05 ? `${who} beat the market on this call.` : got! < -0.05 ? `The market beat ${mine ? "you" : "this forecaster"} on this call.` : "Level with the market on this call."}{" "}
          <b style={{ color: tone(got!) }}>{pts(got!)} points</b>
          {entry.scored ? "" : " · being scored now"}
        </div>
      ) : (
        <>
          <div className="notice">Waiting for the result{entry.endsAt ? `. The market ends ${day(entry.endsAt)}` : ""}. It is recorded automatically once the market is finalized at its source.</div>
          <div className="two">
            <div className="mini"><div className="mono">If it happens</div><b style={{ color: tone(ifYes), fontSize: 18, whiteSpace: "nowrap" }}>{pts(ifYes)} points</b></div>
            <div className="mini"><div className="mono">If it does not</div><b style={{ color: tone(ifNo), fontSize: 18, whiteSpace: "nowrap" }}>{pts(ifNo)} points</b></div>
          </div>
        </>
      )}

      <div className="panel">
        <div className="mono">Stamped</div>
        <div>{day(entry.committedAt * 1000)}</div>
        {d?.rule && (<><div className="mono" style={{ marginTop: 10 }}>How this market is decided</div><div className="rule">{d.rule}</div></>)}
        <div className="mono" style={{ marginTop: 10 }}>The transaction that stamped it</div>
        {txs?.stamped ? <a className="acct" href={tx(txs.stamped.signature)} target="_blank" rel="noreferrer">{txs.stamped.signature}</a> : <div className="rule">{txs ? "Not found in recent history." : "Looking it up…"}</div>}
        {entry.scored && txs?.scored && (<><div className="mono" style={{ marginTop: 10 }}>The transaction that scored it</div><a className="acct" href={tx(txs.scored.signature)} target="_blank" rel="noreferrer">{txs.scored.signature}</a></>)}
        <div className="mono" style={{ marginTop: 10 }}>The account that holds it · Solana devnet</div>
        <a className="acct" href={`https://explorer.solana.com/address/${entry.account}?cluster=devnet`} target="_blank" rel="noreferrer">{entry.account}</a>
        <div className="rule">This account holds the call. It was written once, with the market&apos;s price beside it, and cannot be edited.</div>
      </div>

      {back}
      <p className="muted" style={{ fontSize: 13 }}>Points are the gap between the market&apos;s error and {mine ? "your" : "the forecaster's"} error on this one call. The passport&apos;s skill figure combines every scored call.</p>
    </div>
  );
}
