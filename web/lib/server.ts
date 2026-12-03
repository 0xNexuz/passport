// Server-only helpers: Solana connection, oracle key, Kalshi access. Never import from client code.
import "server-only";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import bs58 from "bs58";
import { importSPKI, jwtVerify } from "jose";
import { normalizeKalshiMarket, type Market } from "./kalshi";
import { PROGRAM_ID, accountDisc, configPda, decodePassport, decodePrediction, passportPda } from "./program";

export const RPC_URL = process.env.RPC_URL || "https://api.devnet.solana.com";
const KALSHI = process.env.KALSHI_BASE || "https://external-api.kalshi.com/trade-api/v2";

export const connection = () => new Connection(RPC_URL, "confirmed");

let cachedOracle: Keypair | null = null;
/** The oracle keypair from the environment. Throws a clear error when it is not configured. */
export function oracle(): Keypair {
  if (cachedOracle) return cachedOracle;
  const raw = process.env.ORACLE_KEYPAIR_JSON;
  if (!raw) throw new HttpError(503, "The oracle is not configured on this server yet.");
  try {
    cachedOracle = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw)));
  } catch {
    throw new HttpError(503, "The oracle key on this server is not valid.");
  }
  return cachedOracle;
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Turns thrown errors into JSON responses without leaking internals. */
export function fail(e: unknown): Response {
  if (e instanceof HttpError) return Response.json({ error: e.message }, { status: e.status });
  console.error(e);
  return Response.json({ error: "Something went wrong on our side. Please try again." }, { status: 500 });
}

export function parsePubkey(v: unknown): PublicKey {
  try {
    if (typeof v !== "string" || v.length < 32 || v.length > 44) throw new Error();
    return new PublicKey(v);
  } catch {
    throw new HttpError(400, "That is not a valid Solana address.");
  }
}

export function parseTicker(v: unknown): string {
  if (typeof v !== "string" || !/^[A-Za-z0-9._-]{1,64}$/.test(v)) throw new HttpError(400, "That is not a valid market.");
  return v;
}

async function kalshiJson(path: string, revalidate: number): Promise<any> {
  let last: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(`${KALSHI}${path}`, { signal: AbortSignal.timeout(12_000), next: { revalidate } });
      if (res.status === 404) throw new HttpError(404, "That market does not exist.");
      if (!res.ok) throw new Error(`Kalshi HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      if (e instanceof HttpError) throw e;
      last = e;
    }
  }
  console.error("kalshi", path, last);
  throw new HttpError(502, "Could not reach the market data source. Please try again.");
}

export interface MarketView {
  market: Market;
  question: string;
  yesLabel: string | null;
  rule: string | null;
  category: string;
  /** The match or event the question is about, when the question alone does not say ("Draw 0-0?"). */
  context: string | null;
  /** The section this market is listed under ("Soccer", "Politics", ...). */
  group: string;
}

// Sections for the market list. Kalshi does not put a topic on each market, so this reads the series code
// (the ticker's first part) and, for sports, the wording of the rule. Anything unrecognised lands in "More markets".
const BY_RULE: Array<[RegExp, string]> = [
  [/\bsoccer\b/i, "Soccer"], [/\bcricket\b/i, "Cricket"], [/\bbasketball\b/i, "Basketball"], [/\bfootball\b/i, "American football"],
  [/\bhockey\b/i, "Ice hockey"], [/\bbaseball\b/i, "Baseball"], [/\btennis\b/i, "Tennis"], [/\bgolf\b/i, "Golf"],
  [/\b(ufc|mma|boxing|bout)\b/i, "Combat sports"], [/\b(esports?|counter-strike|valorant|league of legends|dota)\b/i, "Esports"],
];
const BY_CODE: Array<[RegExp, string]> = [
  [/^(EPL|LALIGA|SERIEA|BUNDES|LIGUE|MLS|SAUDIPL|BRASILEIRO|LIGAMX|UCL|UEL|UECL|EFL|FACUP|COPA|EREDIV|LIGAPORT|SUPERLIG|AFCON|CONCACAF|FIFA|WORLDCUP|SOCCER)/, "Soccer"],
  [/^(WT20|T20|IPL|BBL|WBBL|ODI|CRICKET|PSL)/, "Cricket"],
  [/^(NBA|WNBA|NCAAMB|NCAAWB|NCAAB|EUROLEAGUE)/, "Basketball"],
  [/^(NFL|NCAAF|CFB)/, "American football"],
  [/^(NCAAWV|NCAAMV|VOLLEY)/, "Volleyball"],
  [/^(NHL)/, "Ice hockey"], [/^(MLB)/, "Baseball"], [/^(ATP|WTA|TENNIS)/, "Tennis"], [/^(PGA|GOLF|LIV)/, "Golf"],
  [/^(UFC|BOXING|MMA|PFL)/, "Combat sports"], [/^(CS2|VALORANT|LOL|DOTA|COD|R6|ESPORT)/, "Esports"],
  [/^(F1|NASCAR|INDYCAR|MOTOGP)/, "Motorsport"],
  [/^(BTC|ETH|SOL|XRP|DOGE|CRYPTO)/, "Crypto"],
  [/^(FED|CPI|GDP|JOBS|NFP|PAYROLL|UNEMP|INFL|RECESSION|MORTGAGE|GAS|TSA)|(CC|ARRAY|SPEND|RATE|SALES|ADS|FT)$/, "Economy"],
  [/(TRUMP|BIDEN|^PRES|SENATE|^HOUSE|^GOV|^ELECT|ELECTION|CONGRESS|SCOTUS|CABINET|APPROV|POTUS|MAYOR|PARLIAMENT|VETO|TARIFF)/, "Politics"],
  [/^(NASDAQ|SP500|INX|NDX|WTI|GOLD|OIL|EURUSD|USDJPY|TNOTE|DOW|RUSSELL)/, "Finance"],
  [/^(HIGH|LOW|RAIN|SNOW|TEMP|HURR|WEATHER)/, "Weather"],
  [/(OSCAR|GRAMMY|EMMY|SPOTIFY|NETFLIX|BILLBOARD|TOPSONG|BOXOFFICE|YOUTUBE|ALBUM|MOVIE)/, "Culture"],
];
/**
 * The match a sports question is about, from the wording of its rule. Rules read like
 * "If X wins the A vs B NHL game ...", "... in the A vs B men's college basketball game ..." or
 * "... of the A vs B professional La Liga soccer game ...". Returns "A vs B", or null when the rule names no match.
 */
export function fixtureOf(rule: string | null): string | null {
  const m = rule && /^(.{0,160}?) vs\.? (.{2,80}?) (?:game|match|fight|bout)\b/.exec(rule);
  if (!m) return null;
  const home = m[1]!.split(/\bthe /).pop()!.trim();
  const away = m[2]!
    .replace(/ (?:professional|men's|women's|college)\b.*$/, "")
    .replace(/(?: (?:NHL|NBA|WNBA|NFL|MLB|MLS|NCAA|UFC|ATP|WTA))+$/, "")
    .trim();
  return home.length >= 2 && home.length <= 60 && away.length >= 2 && away.length <= 60 ? `${home} vs ${away}` : null;
}

export function groupOf(code: string, rule: string | null): string {
  for (const [re, name] of BY_CODE) if (re.test(code)) return name;
  if (rule) for (const [re, name] of BY_RULE) if (re.test(rule)) return name;
  return "More markets";
}

function view(raw: any): MarketView | null {
  const market = normalizeKalshiMarket(raw);
  if (!market) return null;
  const s = (v: unknown) => (typeof v === "string" && v.length > 0 ? v : null);
  const fixture = fixtureOf(s(raw.rules_primary));
  const category = (s(raw.event_ticker) ?? market.id).split("-")[0]!.replace(/^KX/, "");
  return {
    market,
    context: fixture,
    question: s(raw.title) ?? market.id,
    yesLabel: s(raw.yes_sub_title),
    rule: s(raw.rules_primary),
    category,
    group: groupOf(category, s(raw.rules_primary)),
  };
}

/** One market, always fresh: this price is what the oracle attests. */
export async function fetchMarket(ticker: string): Promise<MarketView> {
  const j = await kalshiJson(`/markets/${encodeURIComponent(ticker)}`, 0);
  const v = view(j.market ?? j);
  if (!v || v.market.id !== ticker) throw new HttpError(502, "The market data came back in an unexpected shape.");
  return v;
}

/** Open, non-combo markets closing between `fromHours` and `hours` from now. Cached briefly: this is a browse list, not a price source. */
export async function fetchOpenMarkets(hours: number, pages: number, fromHours = 0): Promise<MarketView[]> {
  const now = Math.floor(Date.now() / 1000 / 300) * 300; // 5-minute buckets keep the cache key stable
  const out: MarketView[] = [];
  let cursor = "";
  for (let page = 0; page < pages; page++) {
    const j = await kalshiJson(
      `/markets?status=open&mve_filter=exclude&min_close_ts=${now + fromHours * 3600}&max_close_ts=${now + hours * 3600}&limit=100&cursor=${cursor}`,
      120,
    );
    for (const raw of j.markets ?? []) {
      const v = view(raw);
      if (v) out.push(v);
    }
    cursor = j.cursor ?? "";
    if (!cursor) break;
  }
  return out;
}

/** All program accounts of one type, optionally filtered by a pubkey at an offset. */
export async function programAccounts(
  conn: Connection,
  name: Parameters<typeof accountDisc>[0],
  at?: { offset: number; key: PublicKey },
) {
  const filters = [{ memcmp: { offset: 0, bytes: bs58.encode(accountDisc(name)) } }];
  if (at) filters.push({ memcmp: { offset: at.offset, bytes: at.key.toBase58() } });
  return conn.getProgramAccounts(PROGRAM_ID, { filters });
}

/** 8 disc | admin 32 | oracle 32 | min u32 | t1 i32 | t2 i32 | t3 i32 | bump */
export async function readConfig(conn: Connection) {
  const info = await conn.getAccountInfo(configPda());
  if (!info || info.data.length < 88) throw new HttpError(503, "The program is not set up on this network.");
  const d = info.data;
  return {
    oracle: new PublicKey(d.subarray(40, 72)),
    minScored: d.readUInt32LE(72),
    tierBps: [d.readInt32LE(76), d.readInt32LE(80), d.readInt32LE(84)] as const,
  };
}

// Sign-in check. Privy access tokens are ES256 JWTs; the verification key is the app's PUBLIC key from the Privy
// dashboard (Configuration > App settings), so it is safe to keep in an ordinary environment variable.
const PRIVY_APP_ID = process.env.NEXT_PUBLIC_PRIVY_APP_ID || "cmx62gkj300p50hjw0b8jiaur";
let privyKey: ReturnType<typeof importSPKI> | null = null;
function verificationKey() {
  const raw = process.env.PRIVY_VERIFICATION_KEY?.trim();
  if (!raw) return null;
  if (!privyKey) {
    const body = raw.replace(/\\n/g, "\n");
    const pem = body.includes("BEGIN") ? body : `-----BEGIN PUBLIC KEY-----\n${body}\n-----END PUBLIC KEY-----`;
    privyKey = importSPKI(pem, "ES256");
    privyKey.catch(() => { privyKey = null; });
  }
  return privyKey;
}

/**
 * The signed-in person's Privy user id, taken from a verified `Authorization: Bearer` token.
 * Returns null when PRIVY_VERIFICATION_KEY is not configured: the check is then off and the caller stays open.
 * Throws 401 when the key is configured and the token is missing, expired or not from this app.
 */
export async function signedInUser(req: Request): Promise<string | null> {
  const pending = verificationKey();
  if (!pending) return null;
  let key: Awaited<ReturnType<typeof importSPKI>>;
  try {
    key = await pending;
  } catch (e) {
    console.error("PRIVY_VERIFICATION_KEY could not be read", e);
    throw new HttpError(503, "Sign-in checking is misconfigured on this server. Please tell the team.");
  }
  const token = /^Bearer (.+)$/.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!token) throw new HttpError(401, "Please sign in first.");
  try {
    const { payload } = await jwtVerify(token, key, { issuer: "privy.io", audience: PRIVY_APP_ID, algorithms: ["ES256"] });
    if (typeof payload.sub !== "string" || !payload.sub) throw new Error("no subject");
    return payload.sub;
  } catch {
    throw new HttpError(401, "Your sign-in has expired. Please sign in again.");
  }
}

// Best-effort limiter. Serverless instances do not share memory, so this slows abuse rather than stopping it.
const hits = new Map<string, number[]>();
export function rateLimit(req: Request, key: string, max: number, windowMs: number, who?: string) {
  const ip = who ?? (req.headers.get("x-forwarded-for") ?? "unknown").split(",")[0]!.trim();
  const id = `${key}:${ip}`;
  const now = Date.now();
  const recent = (hits.get(id) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) throw new HttpError(429, "Too many requests. Please wait a minute and try again.");
  recent.push(now);
  hits.set(id, recent);
  if (hits.size > 5000) hits.clear();
}

/** The numbers on a passport, read straight from the chain. No market lookups, so it is quick enough for an image. */
export async function passportSummary(user: PublicKey) {
  const conn = connection();
  const [config, passInfo, preds] = await Promise.all([
    readConfig(conn),
    conn.getAccountInfo(passportPda(user)),
    programAccounts(conn, "Prediction", { offset: 8, key: user }),
  ]);
  const pass = passInfo ? decodePassport(passInfo.data) : null;
  const scored = preds.filter((a) => decodePrediction(a.account.data).scored).length;
  return {
    calls: preds.length,
    waiting: preds.length - scored,
    nScored: pass?.nScored ?? 0,
    skillBps: pass?.skillBps ?? 0,
    tier: pass?.tier ?? 0,
    minScored: config.minScored,
  };
}
