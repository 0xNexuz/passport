"use client";

import { PassportView } from "@/components/PassportView";
import { useForecaster } from "@/components/useForecaster";

export default function MyPassport() {
  const me = useForecaster();
  if (!me.ready) return <div className="skeleton" style={{ minHeight: 520, marginTop: 28 }} aria-busy="true" />;
  if (!me.authenticated) {
    return (
      <div className="predict" style={{ textAlign: "center", paddingTop: 72 }}>
        <h1>Your passport <em>starts with one call.</em></h1>
        <p className="muted">Sign in with your email or your Solana wallet. It is free, and there is nothing to install.</p>
        <button type="button" className="btn dark big" onClick={me.login}>Get your passport</button>
      </div>
    );
  }
  if (!me.address) return <div className="notice" style={{ marginTop: 28 }} aria-busy="true">Preparing your wallet. This takes a few seconds the first time.</div>;
  return <PassportView address={me.address} mine />;
}
