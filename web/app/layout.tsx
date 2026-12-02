import type { Metadata, Viewport } from "next";
import { Nav } from "@/components/Nav";
import { Providers } from "./providers";
import "./globals.css";

export const metadata: Metadata = {
  title: "Forecaster Passport",
  description: "Predict real markets for free. Every call is stamped on Solana and scored against the market's own price.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#F6F3EC" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Caveat:wght@500;600&family=Instrument+Serif:ital@0;1&family=Inter:wght@400;500;600&family=Space+Mono:wght@400;700&display=swap" />
      </head>
      <body>
        <Providers>
          <div className="shell">
            <div className="strip" aria-hidden="true"><span>FCST</span><span>BUILT ON SOLANA</span><span>FREE TO ENTER</span><span>DEVNET · DEC 2026</span><span>V0</span></div>
            <Nav />
            <main>{children}</main>
            <footer className="foot"><span>LIVE ON SOLANA DEVNET · DEMO TIER RULES</span><span>PRACTICE ONLY · NO REAL MONEY AT STAKE</span></footer>
          </div>
        </Providers>
      </body>
    </html>
  );
}
