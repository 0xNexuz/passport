// Stand-ins for the two outside services the app talks to: a Solana RPC node and the Kalshi API.
// They answer only what the app asks, from the state below, and record every transaction the app tries to send.
// Tests change `state` between requests. Nothing here touches a real network.
import http from "node:http";
import type { AddressInfo } from "node:net";
import { PublicKey, Transaction } from "@solana/web3.js";
import bs58 from "bs58";
import { marketHash } from "../lib/kalshi";
import { accountDisc, configPda, marketPda, passportPda, tickerPda } from "../lib/program";

export interface Pred { user: PublicKey; ticker: string; probBps: number; priceBps: number; scored: boolean }

export const state = {
  slot: 424_242,
  balance: 1_000_000_000,
  /** Raw Kalshi market objects by ticker. */
  markets: new Map<string, any>(),
  /** Every account the app can read by address. */
  accounts: new Map<string, Buffer>(),
  predictions: [] as Pred[],
  /** Transaction history by account address, newest first, as the chain returns it. */
  history: new Map<string, Array<{ signature: string; blockTime: number; err: unknown }>>(),
  /** Passport accounts returned when the app lists all passports. */
  passports: [] as Array<{ user: PublicKey; nScored: number; skillBps: number; tier: number }>,
  /** Transactions the app sent, decoded. */
  sent: [] as Transaction[],
  /** When set, the next sendTransaction fails with this message. */
  sendError: null as string | null,
};

export const hashOf = (ticker: string) => Buffer.from(marketHash({ source: "kalshi", id: ticker }));

export function configAccount(oracle: PublicKey, minScored = 10, tiers: [number, number, number] = [300, 800, 1500]) {
  const b = Buffer.alloc(89);
  oracle.toBuffer().copy(b, 40);
  b.writeUInt32LE(minScored, 72);
  tiers.forEach((t, i) => b.writeInt32LE(t, 76 + i * 4));
  return b;
}
export function passportAccount(user: PublicKey, nScored: number, skillBps: number, tier: number) {
  const b = Buffer.alloc(66);
  user.toBuffer().copy(b, 8);
  b.writeUInt32LE(nScored, 40);
  b.writeInt32LE(skillBps, 60);
  b.writeUInt8(tier, 64);
  return b;
}
function predictionAccount(p: Pred) {
  const b = Buffer.alloc(94);
  p.user.toBuffer().copy(b, 8);
  hashOf(p.ticker).copy(b, 40);
  b.writeUInt16LE(p.probBps, 72);
  b.writeUInt16LE(p.priceBps, 74);
  b.writeBigInt64LE(BigInt(Math.floor(Date.now() / 1000) - 3600), 76);
  b.writeUInt8(p.scored ? 1 : 0, 92);
  return b;
}
/** Registers a market's ticker on the stand-in chain, as the first call on it would. */
export function registerTicker(ticker: string) {
  const b = Buffer.alloc(44 + ticker.length + 1);
  hashOf(ticker).copy(b, 8);
  b.writeUInt32LE(ticker.length, 40);
  b.write(ticker, 44);
  state.accounts.set(tickerPda(hashOf(ticker)).toBase58(), b);
}
/** Marks a market as already resolved on the stand-in chain. */
export function resolveOnChain(ticker: string, outcome: 1 | 2) {
  const b = Buffer.alloc(50);
  hashOf(ticker).copy(b, 8);
  b.writeUInt8(outcome, 40);
  state.accounts.set(marketPda(hashOf(ticker)).toBase58(), b);
}
export function setPassport(user: PublicKey, nScored: number, skillBps: number, tier: number) {
  state.accounts.set(passportPda(user).toBase58(), passportAccount(user, nScored, skillBps, tier));
}

/** A Kalshi market as the API returns it. Defaults describe a healthy, open, two-sided market ending in 10 hours. */
export function kalshiMarket(ticker: string, over: Record<string, unknown> = {}) {
  return {
    ticker,
    event_ticker: ticker.split("-").slice(0, -1).join("-"),
    title: `Question for ${ticker}`,
    yes_sub_title: "Yes",
    status: "active",
    result: "",
    close_time: new Date(Date.now() + 10 * 3_600_000).toISOString(),
    yes_bid_dollars: "0.4000",
    yes_ask_dollars: "0.4200",
    volume_fp: "5000.00",
    rules_primary: "If it happens, then the market resolves to Yes.",
    ...over,
  };
}

const wire = (d: Buffer) => ({ data: [d.toString("base64"), "base64"], executable: false, lamports: 1_000_000, owner: "11111111111111111111111111111111", rentEpoch: 0, space: d.length });
const PRED = bs58.encode(accountDisc("Prediction"));
const PASS = bs58.encode(accountDisc("Passport"));
let height = 1000;

function rpc(r: any): any {
  const ok = (result: unknown) => ({ jsonrpc: "2.0", id: r.id, result });
  const ctx = (value: unknown) => ok({ context: { slot: state.slot }, value });
  switch (r.method) {
    case "getSlot": return ok(state.slot);
    case "getSignaturesForAddress": return ok((state.history.get(r.params[0]) ?? []).map((h) => ({ ...h, slot: state.slot, memo: null, confirmationStatus: "finalized" })));
    case "getBalance": return ctx(state.balance);
    case "getBlockHeight": return ok((height += 1000));
    case "getLatestBlockhash": return ctx({ blockhash: bs58.encode(Buffer.alloc(32, 9)), lastValidBlockHeight: height + 150 });
    case "getAccountInfo": { const d = state.accounts.get(r.params[0]); return ctx(d ? wire(d) : null); }
    case "getMultipleAccounts": return ctx(r.params[0].map((k: string) => { const d = state.accounts.get(k); return d ? wire(d) : null; }));
    case "getProgramAccounts": {
      const filters: Array<{ memcmp?: { offset: number; bytes: string } }> = r.params[1]?.filters ?? [];
      const at = (offset: number) => filters.find((f) => f.memcmp?.offset === offset)?.memcmp?.bytes;
      if (at(0) === PASS) return ok(state.passports.map((p) => ({ pubkey: passportPda(p.user).toBase58(), account: wire(passportAccount(p.user, p.nScored, p.skillBps, p.tier)) })));
      if (at(0) !== PRED) return ok([]);
      const user = at(8);
      const hash = at(40);
      return ok(state.predictions
        .filter((p) => (!user || p.user.toBase58() === user) && (!hash || bs58.encode(hashOf(p.ticker)) === hash))
        .map((p, i) => ({ pubkey: new PublicKey(Buffer.alloc(32, 200 + (i % 50))).toBase58(), account: wire(predictionAccount(p)) })));
    }
    case "sendTransaction": {
      if (state.sendError) { const message = state.sendError; state.sendError = null; return { jsonrpc: "2.0", id: r.id, error: { code: -32002, message } }; }
      const tx = Transaction.from(Buffer.from(r.params[0], "base64"));
      state.sent.push(tx);
      return ok(bs58.encode(tx.signature!));
    }
    case "getSignatureStatuses": return ctx(r.params[0].map(() => ({ slot: state.slot, confirmations: 1, err: null, confirmationStatus: "confirmed" })));
    default: return ok(null);
  }
}

const listen = (handler: http.RequestListener) => new Promise<http.Server>((res) => { const s = http.createServer(handler); s.listen(0, "127.0.0.1", () => res(s)); });
const urlOf = (s: http.Server) => `http://127.0.0.1:${(s.address() as AddressInfo).port}`;

export async function startStandins() {
  const rpcServer = await listen((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const j = JSON.parse(body);
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(Array.isArray(j) ? j.map(rpc) : rpc(j)));
    });
  });
  const kalshiServer = await listen((req, res) => {
    const u = new URL(req.url!, "http://x");
    res.setHeader("content-type", "application/json");
    const one = /\/markets\/([^/]+)$/.exec(u.pathname);
    if (one) {
      const m = state.markets.get(decodeURIComponent(one[1]!));
      if (!m) { res.statusCode = 404; res.end(JSON.stringify({ error: { code: "not_found" } })); return; }
      res.end(JSON.stringify({ market: m }));
      return;
    }
    // The list: everything still open, once. The app asks twice (near and far windows); the far one gets nothing.
    const far = Number(u.searchParams.get("min_close_ts") ?? 0) > Date.now() / 1000 + 3600;
    res.end(JSON.stringify({ markets: far ? [] : [...state.markets.values()].filter((m) => m.status === "active"), cursor: "" }));
  });
  return {
    rpcUrl: urlOf(rpcServer),
    kalshiUrl: urlOf(kalshiServer),
    seedConfig: (oracle: PublicKey) => state.accounts.set(configPda().toBase58(), configAccount(oracle)),
    close: () => { rpcServer.close(); kalshiServer.close(); },
  };
}
