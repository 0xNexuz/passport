import type { Metadata } from "next";
import { parseKind } from "@/components/creatures";
import { short } from "@/components/format";
import { AnyPassport } from "./AnyPassport";

type Props = { params: Promise<{ address: string }>; searchParams: Promise<{ c?: string | string[] }> };
const VALID = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

// A shared passport link shows the passport card as its preview picture in X, WhatsApp, Telegram and the like.
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { address } = await params;
  if (!VALID.test(address)) return { title: "Forecaster Passport" };
  const kind = parseKind((await searchParams).c);
  const image = `/api/card?address=${address}${kind === null ? "" : `&c=${kind}`}`;
  const title = `Passport of ${short(address)} · Forecaster Passport`;
  const description = "Every call stamped on Solana and scored against the market's own price. See how this forecaster is doing, then make your own call for free.";
  return {
    title,
    description,
    openGraph: { title, description, type: "profile", images: [{ url: image, width: 1200, height: 630, alt: `Forecaster Passport of ${short(address)}` }] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

export default async function Page({ params, searchParams }: Props) {
  const { address } = await params;
  if (!VALID.test(address)) return <div className="notice err" style={{ marginTop: 28 }} role="alert">That is not a valid passport link.</div>;
  return <AnyPassport address={address} sharedKind={parseKind((await searchParams).c)} />;
}
