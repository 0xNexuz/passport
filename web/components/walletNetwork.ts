"use client";

// Which network the person's own wallet (Phantom, Solflare...) is set to. Wallets refuse the sign-in message when
// the network written in it differs from the one they are on, and a page cannot ask a wallet which one that is.
// So the app assumes the wallet default (mainnet) and lets the person say theirs is in Testnet Mode (devnet).
// This only affects the sign-in message. Calls themselves always go to devnet, sent by the app's own server.
const KEY = "fp-wallet-network";
export type WalletNetwork = "solana:mainnet" | "solana:devnet";

export function walletNetwork(): WalletNetwork {
  try {
    return typeof window !== "undefined" && window.localStorage.getItem(KEY) === "devnet" ? "solana:devnet" : "solana:mainnet";
  } catch {
    return "solana:mainnet";
  }
}

/** Saves the choice and reloads, so the sign-in box starts again with the right network. */
export function switchWalletNetwork(to: WalletNetwork) {
  try { window.localStorage.setItem(KEY, to === "solana:devnet" ? "devnet" : "mainnet"); } catch { /* private mode */ }
  window.location.reload();
}
