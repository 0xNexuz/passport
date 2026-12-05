import type { Metadata } from "next";
import { short } from "@/components/format";
import { CallView } from "./CallView";

type Props = { params: Promise<{ address: string; ticker: string }> };
const VALID = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const TICKER = /^[A-Za-z0-9._-]{1,48}$/;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { address } = await params;
  return { title: VALID.test(address) ? `A call by ${short(address)} · Forecaster Passport` : "Forecaster Passport" };
}

// One stamped call in full: what was asked, what this forecaster said, what the market said, and how it ended.
export default async function Page({ params }: Props) {
  const { address, ticker: raw } = await params;
  const ticker = decodeURIComponent(raw);
  if (!VALID.test(address) || !TICKER.test(ticker)) return <div className="notice err" style={{ marginTop: 28 }} role="alert">That is not a valid link to a call.</div>;
  return <CallView address={address} ticker={ticker} />;
}
