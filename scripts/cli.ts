// Operator CLI for Forecaster Passport (devnet).
//
//   npx tsx cli.ts list [--limit 15] [--hours 72] [--pages 12]
//   npx tsx cli.ts commit --ticker <KALSHI_TICKER> --prob <1-99> [--user <keypair.json>] [--dry-run]
//   npx tsx cli.ts resolve [--dry-run]      (finds markets and predictions on-chain; no local log needed)
//   npx tsx cli.ts backfill                 (registers on-chain the tickers of predictions made before the registry existed)
//   npx tsx cli.ts show [--user <keypair.json> | --address <PUBKEY>]
//
// The oracle key (default ~/passport-oracle.json) co-signs commits and pays fees. Keys are read
// from disk and never printed. Every commit is appended to data/commits.jsonl (public data only).
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Connection, Keypair, PublicKey, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import {
  DEFAULT_WINDOW, isPredictable, marketHash, marketHashHex, normalizeKalshiMarket, resolvedOutcome,
  type Market,
} from "../packages/markets/src/kalshi";
import bs58 from "bs58";
import {
  PROGRAM_ID, accountDisc, commitIx, decodeMarketInfo, decodeMarketResult, decodePassport,
  decodePrediction, marketPda, passportPda, predictionPda, registerIx, resolveIx, scoreIx, tickerPda,
} from "./lib";

const KALSHI = process.env.KALSHI_BASE ?? "https://external-api.kalshi.com/trade-api/v2";
const RPC = process.env.RPC_URL ?? "https://api.devnet.solana.com";
const LOG = join(dirname(fileURLToPath(import.meta.url)), "..", "data", "commits.jsonl");

const argv = process.argv.slice(3);
const arg = (name: string, fallback?: string) => {
  const i = argv.indexOf(`--${name}`);
  return i > -1 && argv[i + 1] !== undefined ? argv[i + 1]! : fallback;
};
const flag = (name: string) => argv.includes(`--${name}`);
const expand = (p: string) => p.replace(/^~/, homedir());
const loadKey = (p: string) => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(expand(p), "utf8"))));
const oracleKey = () => loadKey(process.env.ORACLE_KEYPAIR ?? "~/passport-oracle.json");
const userKey = () => loadKey(arg("user", "~/.config/solana/id.json")!);

function describe(e: unknown): string {
  if (!(e instanceof Error)) return String(e);
  const cause = (e as { cause?: { code?: string; message?: string } }).cause;
  return cause ? `${e.message} (${cause.code ?? ""} ${cause.message ?? ""})`.trim() : e.message;
}

/** Same request through curl, which copes better with flaky links (HTTP/1.1, built-in retries). */
function curlJson(url: string): any {
  const out = execFileSync(
    "curl",
    ["-fsS", "--http1.1", "--retry", "3", "--retry-all-errors", "--max-time", "60", url],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] },
  );
  return JSON.parse(out);
}

async function getJson(url: string): Promise<any> {
  let fetchErr = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(45_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      fetchErr = describe(e);
    }
  }
  try {
    return curlJson(url);
  } catch (e) {
    const curlErr = e instanceof Error ? ((e as { stderr?: string }).stderr || e.message).toString().trim() : String(e);
    throw new Error(`could not fetch ${url}\n  node fetch: ${fetchErr}\n  curl: ${curlErr}`);
  }
}

/** fetch with retries for the Solana RPC. Re-sending a signed transaction is safe: same signature. */
const retryFetch: typeof fetch = async (input, init) => {
  let last: unknown;
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      return await fetch(input, init);
    } catch (e) {
      last = e;
      await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
  }
  throw new Error(`Solana RPC unreachable after 5 tries: ${describe(last)}`);
};
const connect = () => new Connection(RPC, { commitment: "confirmed", fetch: retryFetch });

async function fetchMarket(ticker: string): Promise<{ raw: any; market: Market }> {
  const j = await getJson(`${KALSHI}/markets/${encodeURIComponent(ticker)}`);
  const raw = j.market ?? j;
  const market = normalizeKalshiMarket(raw);
  if (!market) throw new Error(`could not read market ${ticker} (missing or unexpected fields)`);
  if (market.id !== ticker) throw new Error(`asked for ${ticker} but got ${market.id}`);
  return { raw, market };
}

const fmtTime = (ms: number) => new Date(ms).toISOString().replace(".000Z", "Z");
const window = () => ({ nowMs: Date.now(), ...DEFAULT_WINDOW });

async function list() {
  const limit = Number(arg("limit", "15"));
  const hours = Number(arg("hours", "72"));
  const now = Math.floor(Date.now() / 1000);
  const found: { raw: any; market: Market }[] = [];
  let cursor = "";
  let scanned = 0;
  const pages = Number(arg("pages", "12"));
  const rejected: Record<string, number> = {};
  for (let page = 0; page < pages; page++) {
    // Small pages: large responses get cut off on slow connections.
    const j = await getJson(
      `${KALSHI}/markets?status=open&mve_filter=exclude&min_close_ts=${now}&max_close_ts=${now + hours * 3600}&limit=50&cursor=${cursor}`,
    );
    for (const raw of j.markets ?? []) {
      scanned++;
      const market = normalizeKalshiMarket(raw);
      const check = market
        ? isPredictable(market, { ...window(), maxCloseInMs: hours * 3_600_000 })
        : ({ ok: false, reason: "unreadable" } as const);
      if (market && check.ok) found.push({ raw, market });
      else if (!check.ok) rejected[check.reason] = (rejected[check.reason] ?? 0) + 1;
    }
    cursor = j.cursor ?? "";
    if (!cursor) break;
  }
  found.sort((a, b) => (b.market.volumeFp ?? 0) - (a.market.volumeFp ?? 0));
  console.log(`scanned ${scanned} open markets; ${found.length} predictable; showing top ${Math.min(limit, found.length)} by volume`);
  const why = Object.entries(rejected).sort((a, b) => b[1] - a[1]).map(([r, n]) => `${r} ${n}`).join(", ");
  console.log(`rejected: ${why || "none"}${cursor ? "   (more markets exist: raise --pages)" : ""}\n`);
  for (const { raw, market } of found.slice(0, limit)) {
    console.log(`${market.id}`);
    console.log(`  ${raw.title ?? ""}${raw.yes_sub_title ? `  [YES = ${raw.yes_sub_title}]` : ""}`);
    console.log(`  market says YES ${(market.yesPriceBps! / 100).toFixed(1)}%   spread ${(market.spreadBps! / 100).toFixed(1)}%   volume ${market.volumeFp}   ends ${fmtTime(market.endsAtMs)}`);
    if (typeof raw.rules_primary === "string") console.log(`  rule: ${raw.rules_primary.slice(0, 220)}`);
    console.log();
  }
}

async function commit() {
  const ticker = arg("ticker");
  const probPct = Number(arg("prob"));
  if (!ticker) throw new Error("--ticker is required");
  if (!Number.isFinite(probPct) || probPct < 1 || probPct > 99) throw new Error("--prob must be between 1 and 99 (percent chance of YES)");
  const probBps = Math.round(probPct * 100);

  const { raw, market } = await fetchMarket(ticker);
  const check = isPredictable(market, window());
  if (!check.ok) throw new Error(`market is not predictable right now: ${check.reason}`);

  const user = userKey();
  const oracle = oracleKey();
  const hash = marketHash(market);
  const conn = connect();

  console.log(`market:  ${market.id}\n         ${raw.title ?? ""}${raw.yes_sub_title ? `  [YES = ${raw.yes_sub_title}]` : ""}`);
  console.log(`price:   market says YES ${(market.yesPriceBps! / 100).toFixed(1)}%  (snapshot now, attested by oracle)`);
  console.log(`you:     YES ${(probBps / 100).toFixed(1)}%\nends:    ${fmtTime(market.endsAtMs)}\nuser:    ${user.publicKey.toBase58()}\nhash:    ${marketHashHex(market)}`);

  if (await conn.getAccountInfo(predictionPda(user.publicKey, hash))) {
    throw new Error("this wallet already predicted this market; predictions cannot be changed");
  }
  if (await conn.getAccountInfo(marketPda(hash))) throw new Error("market already has an on-chain result");
  if (flag("dry-run")) return console.log("dry run: nothing sent");

  // The price was read just above; the program rejects the commit if it lands more than ~30 seconds after this slot.
  const attestedSlot = await conn.getSlot("confirmed");
  // Register the ticker on-chain in the same transaction, so the market can always be looked up.
  const tx = new Transaction()
    .add(registerIx(oracle.publicKey, hash, market.id))
    .add(commitIx(user.publicKey, oracle.publicKey, hash, probBps, market.yesPriceBps!, attestedSlot));
  tx.feePayer = oracle.publicKey;
  let signature: string | null = null;
  try {
    signature = await sendAndConfirmTransaction(conn, tx, [oracle, user]);
  } catch (e) {
    // The network may have dropped after the transaction landed. Check before giving up.
    const landed = await conn.getAccountInfo(predictionPda(user.publicKey, hash)).catch(() => null);
    if (!landed) throw e;
    console.log("connection dropped while confirming, but the prediction IS on-chain");
  }
  const record = {
    ticker: market.id, hash: marketHashHex(market), user: user.publicKey.toBase58(), probBps,
    marketPriceBps: market.yesPriceBps, spreadBps: market.spreadBps, volumeFp: market.volumeFp,
    endsAt: fmtTime(market.endsAtMs), committedAt: new Date().toISOString(), cluster: RPC, signature,
  };
  appendFileSync(LOG, JSON.stringify(record) + "\n");
  console.log(`\ncommitted. signature: ${signature ?? "(not captured)"}`);
  console.log(
    signature
      ? `https://explorer.solana.com/tx/${signature}?cluster=devnet`
      : `https://explorer.solana.com/address/${predictionPda(user.publicKey, hash).toBase58()}?cluster=devnet`,
  );
}

function readLog(): any[] {
  if (!existsSync(LOG)) return [];
  return readFileSync(LOG, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
}

/** All accounts of one type owned by the program. */
async function programAccounts(conn: Connection, name: Parameters<typeof accountDisc>[0]) {
  return conn.getProgramAccounts(PROGRAM_ID, {
    filters: [{ memcmp: { offset: 0, bytes: bs58.encode(accountDisc(name)) } }],
  });
}

async function resolve() {
  const conn = connect();
  const oracle = oracleKey();
  const infos = (await programAccounts(conn, "MarketInfo")).map((a) => decodeMarketInfo(a.account.data));
  const preds = (await programAccounts(conn, "Prediction")).map((a) => decodePrediction(a.account.data));
  const tickerByHash = new Map(infos.map((m) => [m.hash.toString("hex"), m.ticker]));
  const orphans = preds.filter((p) => !tickerByHash.has(p.hash.toString("hex"))).length;
  console.log(`${preds.length} predictions on-chain across ${tickerByHash.size} registered markets`);
  if (orphans > 0) console.log(`WARNING: ${orphans} predictions have no registered ticker. Run: npx tsx cli.ts backfill`);
  let resolvedNow = 0;
  let scoredNow = 0;
  for (const [hashHex, ticker] of tickerByHash) {
    const hash = Buffer.from(hashHex, "hex");
    const open = preds.filter((p) => p.hash.toString("hex") === hashHex && !p.scored);
    let onchain = await conn.getAccountInfo(marketPda(hash));
    if (!onchain) {
      if (open.length === 0) continue; // nothing waiting on this market
      let market: Market;
      try {
        market = (await fetchMarket(ticker)).market;
      } catch (e) {
        console.log(`- ${ticker}: could not read from Kalshi (${describe(e)})`);
        continue;
      }
      const outcome = resolvedOutcome(market); // finalized yes/no only
      if (outcome === null) {
        console.log(`- ${ticker}: not final yet (status ${market.status}, result '${market.result}')`);
        continue;
      }
      console.log(`- ${ticker}: Kalshi finalized ${market.result.toUpperCase()}; recording on-chain`);
      if (flag("dry-run")) continue;
      const sig = await sendAndConfirmTransaction(conn, new Transaction().add(resolveIx(oracle.publicKey, hash, outcome)), [oracle]);
      console.log(`  resolved: ${sig}`);
      resolvedNow++;
      onchain = await conn.getAccountInfo(marketPda(hash));
    }
    if (!onchain || flag("dry-run")) continue;
    for (const p of open) {
      const sig = await sendAndConfirmTransaction(conn, new Transaction().add(scoreIx(new PublicKey(p.user), hash)), [oracle]);
      console.log(`  ${ticker}: scored ${p.user} (${sig})`);
      scoredNow++;
    }
  }
  console.log(`done: ${resolvedNow} markets resolved, ${scoredNow} predictions scored this run`);
}

async function backfill() {
  const conn = connect();
  const oracle = oracleKey();
  const tickers = [...new Set(readLog().map((r) => r.ticker as string))];
  for (const ticker of tickers) {
    const hash = marketHash({ source: "kalshi", id: ticker });
    if (await conn.getAccountInfo(tickerPda(hash))) { console.log(`- ${ticker}: already registered`); continue; }
    const sig = await sendAndConfirmTransaction(conn, new Transaction().add(registerIx(oracle.publicKey, hash, ticker)), [oracle]);
    console.log(`- ${ticker}: registered (${sig})`);
  }
}

async function show() {
  const address = arg("address");
  const user = address ? new PublicKey(address) : userKey().publicKey;
  const conn = connect();
  const info = await conn.getAccountInfo(passportPda(user));
  if (!info) return console.log(`no passport yet for ${user.toBase58()}`);
  const p = decodePassport(info.data);
  console.log({ ...p, sumUserBrier: p.sumUserBrier.toString(), sumMarketBrier: p.sumMarketBrier.toString(), skillPct: p.skillBps / 100 });
}

const commands: Record<string, () => Promise<void>> = { list, commit, resolve, backfill, show };
const run = commands[process.argv[2] ?? ""];
if (!run) {
  console.log("usage: npx tsx cli.ts <list|commit|resolve|backfill|show> [options]   (see top of scripts/cli.ts)");
  process.exit(1);
}
run().catch((e) => {
  console.error(`ERROR: ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});
