"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "./Blip";
import { useForecaster } from "./useForecaster";

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

export function Nav() {
  const path = usePathname();
  const { ready, authenticated, login, logout, address } = useForecaster();
  const tab = (href: string, label: string, on: boolean) => (
    <Link href={href} className={on ? "tab on" : "tab"} aria-current={on ? "page" : undefined}>{label}</Link>
  );
  return (
    <nav className="nav">
      <Link href="/" className="brand" aria-label="Forecaster Passport home"><Logo /><span>Forecaster Passport</span></Link>
      <div className="tabs glass" role="navigation" aria-label="Sections">
        {tab("/", "Markets", path === "/" || path.startsWith("/predict"))}
        {tab("/how", "How it works", path.startsWith("/how"))}
        {tab("/board", "The board", path.startsWith("/board"))}
        {tab("/passport", "My passport", path.startsWith("/passport"))}
      </div>
      {!ready ? (
        <span className="btn dark navcta" aria-busy="true">Loading…</span>
      ) : authenticated ? (
        <button type="button" className="btn ghost navcta" onClick={logout} title="Sign out">{address ? short(address) : "Signed in"}<span className="hide-s"> · Sign out</span><span className="show-s" aria-hidden="true"> ⏻</span></button>
      ) : (
        <button type="button" className="btn dark navcta" onClick={login}>Get your passport</button>
      )}
    </nav>
  );
}
