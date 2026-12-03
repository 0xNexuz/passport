"use client";

import { PrivyProvider } from "@privy-io/react-auth";
import { toSolanaWalletConnectors } from "@privy-io/react-auth/solana";
import { createSolanaRpc, createSolanaRpcSubscriptions } from "@solana/kit";
import { useState } from "react";
import { Diagnostics } from "@/components/Diagnostics";
import { walletNetwork } from "@/components/walletNetwork";

// Public identifier, safe to ship to the browser.
const APP_ID = process.env.NEXT_PUBLIC_PRIVY_APP_ID || "cmx62gkj300p50hjw0b8jiaur";

export function Providers({ children }: { children: React.ReactNode }) {
  const [network] = useState(walletNetwork);
  return (
    <PrivyProvider
      appId={APP_ID}
      config={{
        appearance: {
          walletChainType: "solana-only",
          theme: "light",
          accentColor: "#17150F",
          // Privy's default list is Ethereum wallets, which a Solana-only app hides. Name the Solana ones.
          walletList: ["detected_solana_wallets", "phantom", "solflare", "backpack", "jupiter", "wallet_connect_qr_solana"],
        },
        loginMethods: ["email", "wallet"],
        // People who sign in with email get a wallet made for them. People who bring a wallet keep theirs.
        embeddedWallets: { solana: { createOnLogin: "users-without-wallets" }, showWalletUIs: false },
        // `chain` is written into the wallet sign-in message; Phantom refuses the message if it is not the wallet's own network.
        externalWallets: { solana: { connectors: toSolanaWalletConnectors(), chain: network } },
        solana: {
          rpcs: {
            "solana:devnet": {
              rpc: createSolanaRpc("https://api.devnet.solana.com"),
              rpcSubscriptions: createSolanaRpcSubscriptions("wss://api.devnet.solana.com"),
            },
          },
        },
      }}
    >
      {children}
      <Diagnostics />
    </PrivyProvider>
  );
}
