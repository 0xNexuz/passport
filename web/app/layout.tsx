import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import { Nav } from "@/components/Nav";
import { Providers } from "./providers";
import "./globals.css";

const SITE = process.env.NEXT_PUBLIC_SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "https://fcpst.vercel.app");
const DESCRIPTION = "Predict real markets for free. Every call is stamped on Solana and scored against the market's own price.";

const EARLY_REPORTER = "(function(){var n=0;function send(d){if(n++>12)return;try{navigator.sendBeacon?navigator.sendBeacon(\"/api/report\",new Blob([JSON.stringify(d)],{type:\"application/json\"})):0}catch(e){}}\nvar f=window.fetch;window.fetch=function(a,b){return f.apply(this,arguments).then(function(r){try{var u=typeof a===\"string\"?a:(a&&a.url)||String(a);if(!r.ok&&/auth\\.privy\\.io\\/api\\/v1\\/(siws|passwordless|sessions|wallets)/.test(u)){var m;try{m=JSON.parse(b&&b.body).message}catch(e){}r.clone().text().then(function(t){send({kind:\"privy-refused\",path:new URL(u).pathname,status:r.status,body:t,message:m})})}}catch(e){}return r})};\nfunction text(x){try{if(x instanceof Error)return x.name+\": \"+x.message+(x.code?\" [code \"+x.code+\"]\":\"\")+(x.cause?\" | cause: \"+(x.cause.message||x.cause):\"\");if(typeof x===\"object\")return JSON.stringify(x);return String(x)}catch(e){return \"?\"}}\n[\"warn\",\"error\"].forEach(function(k){var o=console[k];console[k]=function(){try{var t=Array.prototype.map.call(arguments,text).join(\" \");if(/privy|wallet|siws|sign|phantom|solflare/i.test(t)&&!/Download the React DevTools/.test(t))send({kind:\"console-\"+k,body:t})}catch(e){}return o.apply(console,arguments)}})})();";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: "Forecaster Passport",
  description: DESCRIPTION,
  openGraph: { title: "Forecaster Passport", description: DESCRIPTION, siteName: "Forecaster Passport", type: "website", images: [{ url: "/api/card", width: 1200, height: 630, alt: "Forecaster Passport" }] },
  twitter: { card: "summary_large_image", title: "Forecaster Passport", description: DESCRIPTION, images: ["/api/card"] },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#F6F3EC" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        {/* Runs before anything else so it can see sign-in failures: reports refused wallet-service requests and
            wallet-related console errors to /api/report. Refusals only; successful responses are never read. */}
        <script dangerouslySetInnerHTML={{ __html: EARLY_REPORTER }} />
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
        <Analytics />
      </body>
    </html>
  );
}
