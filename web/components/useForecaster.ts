"use client";

import { usePrivy } from "@privy-io/react-auth";
import { useSignTransaction, useWallets } from "@privy-io/react-auth/solana";
import { walletNetwork } from "./walletNetwork";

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
  // A wallet made for an email sign-in lives inside the app. Anything else (Phantom, Solflare...) is the person's own.
  const external = !!wallet && (wallet.standardWallet as { isPrivyWallet?: boolean }).isPrivyWallet !== true;

  return {
    ready,
    authenticated,
    login,
    /** Signs out and, for a browser wallet, disconnects it from this site as well. */
    logout: async () => {
      await Promise.allSettled(wallets.filter((w) => (w.standardWallet as { isPrivyWallet?: boolean }).isPrivyWallet !== true).map((w) => w.disconnect()));
      await logout();
    },
    /** True when the person signed in with their own browser wallet instead of email. */
    external,
    address: wallet?.address ?? null,
    /** A short-lived token proving who is signed in, for the server. Null when signed out. */
    token: () => getAccessToken().catch(() => null),
    /** Adds the user's signature to a base64 transaction and returns it as base64. Nothing is sent. */
    sign: async (transactionB64: string) => {
      if (!wallet) throw new Error("Your wallet is not ready yet. Please wait a moment and try again.");
      const transaction = toBytes(transactionB64);
      let signedTransaction: Uint8Array;
      // A browser wallet refuses a request that names a network other than the one it is set to, so name the wallet's
      // own network. It only affects what the wallet previews: the signature is the same, and the app's server sends
      // the call to devnet whichever network the wallet is on.
      const chain = external ? walletNetwork() : "solana:devnet";
      try {
        ({ signedTransaction } = await signTransaction({ transaction, wallet, chain }));
      } catch (e) {
        // Some wallets do not list a network and refuse for that reason alone. Ask once more without naming one.
        if (!(e instanceof Error) || !/chain|network|unsupported/i.test(e.message)) throw e;
        ({ signedTransaction } = await signTransaction({ transaction, wallet }));
      }
      return toB64(signedTransaction);
    },
  };
}
