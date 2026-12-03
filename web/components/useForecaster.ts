"use client";

import { usePrivy } from "@privy-io/react-auth";
import { useSignTransaction, useWallets } from "@privy-io/react-auth/solana";

const toBytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const toB64 = (bytes: Uint8Array) => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
};

/** The signed-in forecaster: their Solana address and a way to sign a server-built transaction. */
export function useForecaster() {
  const { ready, authenticated, login, logout, getAccessToken } = usePrivy();
  const { wallets } = useWallets();
  const { signTransaction } = useSignTransaction();
  const wallet = authenticated ? (wallets[0] ?? null) : null;

  return {
    ready,
    authenticated,
    login,
    logout,
    address: wallet?.address ?? null,
    /** A short-lived token proving who is signed in, for the server. Null when signed out. */
    token: () => getAccessToken().catch(() => null),
    /** Adds the user's signature to a base64 transaction and returns it as base64. Nothing is sent. */
    sign: async (transactionB64: string) => {
      if (!wallet) throw new Error("Your wallet is not ready yet. Please wait a moment and try again.");
      const transaction = toBytes(transactionB64);
      let signedTransaction: Uint8Array;
      try {
        ({ signedTransaction } = await signTransaction({ transaction, wallet, chain: "solana:devnet" }));
      } catch (e) {
        // Some browser wallets do not list devnet among their networks and refuse the request for that reason alone.
        // Signing does not depend on the network, so ask once more without naming it.
        if (!(e instanceof Error) || !/chain|network|unsupported/i.test(e.message)) throw e;
        ({ signedTransaction } = await signTransaction({ transaction, wallet }));
      }
      return toB64(signedTransaction);
    },
  };
}
