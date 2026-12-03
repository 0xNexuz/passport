"use client";

import { useLogin } from "@privy-io/react-auth";
import { useState } from "react";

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
  return (
    <div role="alert" className="notice err" style={{ position: "fixed", zIndex: 60, left: 12, right: 12, bottom: 84, maxWidth: 520, margin: "0 auto", boxShadow: "0 12px 30px rgba(23,21,15,.2)" }}>
      Sign-in did not finish (code: <b>{code}</b>). Email sign-in still works if your wallet keeps failing.{" "}
      <button type="button" onClick={() => setCode(null)} style={{ background: "none", border: 0, textDecoration: "underline", cursor: "pointer", padding: 0 }}>Dismiss</button>
    </div>
  );
}
