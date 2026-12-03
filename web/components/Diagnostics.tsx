"use client";

import { useLogin } from "@privy-io/react-auth";
import { useEffect, useState } from "react";

const report = (data: Record<string, unknown>) => {
  try {
    void fetch("/api/report", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data), keepalive: true }).catch(() => null);
  } catch { /* reporting must never break the page */ }
};

/**
 * Makes sign-in failures visible. When the wallet service refuses a sign-in step, the reason it gives is sent to the
 * server log and the failure code is shown on the page, instead of only a generic "could not log in".
 * Only refusals are reported. Successful responses (which carry session tokens) are never read.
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

  useEffect(() => {
    const original = window.fetch;
    window.fetch = async (...args: Parameters<typeof fetch>) => {
      const res = await original(...args);
      try {
        const url = typeof args[0] === "string" ? args[0] : args[0] instanceof URL ? args[0].href : args[0].url;
        if (!res.ok && /auth\.privy\.io\/api\/v1\/(siws|passwordless|sessions|wallets)/.test(url)) {
          const sent = typeof args[1]?.body === "string" ? args[1].body : "";
          let message: string | undefined;
          try { message = JSON.parse(sent).message; } catch { /* no readable request body */ }
          void res.clone().text().then((body) => report({ kind: "privy-refused", path: new URL(url).pathname, status: res.status, body, message }));
        }
      } catch { /* never interfere with the request itself */ }
      return res;
    };
    return () => { window.fetch = original; };
  }, []);

  if (!code) return null;
  return (
    <div role="alert" className="notice err" style={{ position: "fixed", zIndex: 60, left: 12, right: 12, bottom: 84, maxWidth: 520, margin: "0 auto", boxShadow: "0 12px 30px rgba(23,21,15,.2)" }}>
      Sign-in did not finish (code: <b>{code}</b>). Email sign-in still works if your wallet keeps failing.{" "}
      <button type="button" onClick={() => setCode(null)} style={{ background: "none", border: 0, textDecoration: "underline", cursor: "pointer", padding: 0 }}>Dismiss</button>
    </div>
  );
}
