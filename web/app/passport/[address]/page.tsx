"use client";

import { use } from "react";
import { PassportView } from "@/components/PassportView";
import { useForecaster } from "@/components/useForecaster";

export default function AnyPassport({ params }: { params: Promise<{ address: string }> }) {
  const { address } = use(params);
  const me = useForecaster();
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) return <div className="notice err" style={{ marginTop: 28 }} role="alert">That is not a valid passport link.</div>;
  return <PassportView address={address} mine={me.address === address} />;
}
