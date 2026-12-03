"use client";

import { useLogin } from "@privy-io/react-auth";
import { useState } from "react";
import { switchWalletNetwork, walletNetwork } from "./walletNetwork";

const report = (data: Record<string, unknown>) => {
  try {
    void fetch("/api/report", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data), keepalive: true }).catch(() => null);
  } catch { /* reporting must never break the page */ }
};

/**
 * Shows the failure code when a sign-in does not finish, and reports it. The details (what the wallet service
 * or the wallet itself said) are collected by the small script in app/layout.tsx, which has to load first.
 */
export function Diagnostics() {
  const [code, setCode] = useState<string | null>(null);
  useLogin({
    onError: (error) => {
      const c = String(error);
      if (c === "exited_auth_flow" || c === "user_exited_auth_flow") return; // the person closed the box themselves
      setCode(c);
      report({ kind: "login-error", code: c });
    },
    onComplete: () => setCode(null),
  });

  if (!code) return null;
  const box = { position: "fixed", zIndex: 60, left: 12, right: 12, bottom: 84, maxWidth: 560, margin: "0 auto", boxShadow: "0 12px 30px rgba(23,21,15,.2)" } as const;
  const dismiss = <button type="button" onClick={() => setCode(null)} style={{ background: "none", border: 0, textDecoration: "underline", cursor: "pointer", padding: 0 }}>Dismiss</button>;

  // A wallet refuses the sign-in message when it is set to a different network than the message names.
  if (code === "generic_connect_wallet_error") {
    const onDevnet = walletNetwork() === "solana:devnet";
    return (
      <div role="alert" className="notice err" style={box}>
        <strong>Your wallet refused the sign-in.</strong> This usually means the wallet is set to a different network than the app expected ({onDevnet ? "devnet" : "mainnet, the usual setting"}).
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", margin: "12px 0 8px" }}>
          <button type="button" className="btn dark" style={{ minHeight: 44 }} onClick={() => switchWalletNetwork(onDevnet ? "solana:mainnet" : "solana:devnet")}>
            {onDevnet ? "My wallet is on mainnet: try that" : "My wallet is in Testnet Mode (devnet): try that"}
          </button>
        </div>
        The page will reload, then sign in again. Email sign-in works either way. {dismiss}
      </div>
    );
  }
  return (
    <div role="alert" className="notice err" style={box}>
      Sign-in did not finish (code: <b>{code}</b>). Email sign-in still works if your wallet keeps failing. {dismiss}
    </div>
  );
}
