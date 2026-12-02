"use client";

import { PassportView } from "@/components/PassportView";
import { useForecaster } from "@/components/useForecaster";

export function AnyPassport({ address, sharedKind }: { address: string; sharedKind: number | null }) {
  const me = useForecaster();
  return <PassportView address={address} mine={me.address === address} sharedKind={sharedKind} />;
}
