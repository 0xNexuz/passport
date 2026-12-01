/**
 * Kalshi market adapter for Forecaster Passport.
 *
 * Field names follow Kalshi's published GET /markets schema (docs.kalshi.com):
 * `yes_bid_dollars`, `yes_ask_dollars`, `close_time` (ISO date-time), `status`
 * (lifecycle enum) and `result` ('yes' | 'no' | 'scalar' | ''). STATUS: UNVERIFIED
 * against a live response until a real sample is checked; see docs/PROJECT_CONTEXT.md.
 *
 * Design rule: fail closed. A market with a missing or odd field is excluded, never guessed.
 */
import { createHash } from "node:crypto";

// Must match crates/passport-math/src/lib.rs.
export const MIN_MARKET_PRICE_BPS = 500;
export const MAX_MARKET_PRICE_BPS = 9_500;
export const OUTCOME_YES = 1;
export const OUTCOME_NO = 2;

export type KalshiResult = "yes" | "no" | "scalar" | "";

export interface Market {
  source: "kalshi";
  /** Kalshi market ticker. */
  id: string;
  title: string;
  closeTimeMs: number;
  /** Lifecycle status string exactly as the API returned it. */
  status: string;
  /** Mid of YES bid and ask in bps, or null when no reliable two-sided quote exists. */
  yesPriceBps: number | null;
  /** YES ask minus bid in bps, or null when there is no reliable quote. */
  spreadBps: number | null;
  result: KalshiResult;
  /** True for multivariate (combo/parlay) markets, which are never offered for prediction. */
  isCombo: boolean;
}

type Raw = Record<string, unknown>;

/** Parse a dollar amount (string or number) in [0, 1] into bps. Null if anything is off. */
export function dollarsToBps(v: unknown): number | null {
  if (typeof v === "string") {
    if (v.trim() === "") return null;
  } else if (typeof v !== "number") {
    return null;
  }
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 1) return null;
  return Math.round(n * 10_000);
}

function asString(v: unknown): string | null {
  return typeof v === "string" && v.length > 0 ? v : null;
}

/** Normalize one raw Kalshi market object. Returns null if required fields are missing. */
export function normalizeKalshiMarket(raw: unknown): Market | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Raw;

  const id = asString(r.ticker);
  const status = asString(r.status);
  const closeRaw = asString(r.close_time);
  if (!id || !status || !closeRaw) return null;

  const closeTimeMs = Date.parse(closeRaw);
  if (!Number.isFinite(closeTimeMs)) return null;

  const resultRaw = r.result === undefined || r.result === null ? "" : r.result;
  if (resultRaw !== "yes" && resultRaw !== "no" && resultRaw !== "scalar" && resultRaw !== "") {
    return null;
  }

  // Price is the mid of a two-sided quote. A zero bid means nobody is bidding, and a stale
  // last-trade price is not used: both would make the benchmark unreliable.
  const bid = dollarsToBps(r.yes_bid_dollars);
  const ask = dollarsToBps(r.yes_ask_dollars);
  let yesPriceBps: number | null = null;
  let spreadBps: number | null = null;
  if (bid !== null && ask !== null && bid > 0 && ask >= bid) {
    yesPriceBps = Math.round((bid + ask) / 2);
    spreadBps = ask - bid;
  }

  const title = asString(r.yes_sub_title) ?? asString(r.title) ?? id;
  // Kalshi marks multivariate markets with `mve_collection_ticker` (docs.kalshi.com).
  const isCombo = asString(r.mve_collection_ticker) !== null;
  return { source: "kalshi", id, title, closeTimeMs, status, yesPriceBps, spreadBps, result: resultRaw, isCombo };
}

export interface PredictWindow {
  nowMs: number;
  /** Reject markets closing sooner than this (limits last-minute information advantage). */
  minCloseInMs: number;
  /** Reject markets closing later than this (keeps results inside the hackathon window). */
  maxCloseInMs: number;
  /** Reject markets whose bid-ask spread is wider than this, because the price is unreliable. */
  maxSpreadBps: number;
}

export const DEFAULT_WINDOW = {
  minCloseInMs: 60 * 60 * 1000,
  maxCloseInMs: 72 * 60 * 60 * 1000,
  maxSpreadBps: 1_000,
} as const;

export type Predictable = { ok: true } | { ok: false; reason: string };

const OPEN_STATUSES = new Set(["active", "open"]);

/** Can a user commit a prediction on this market right now? */
export function isPredictable(m: Market, w: PredictWindow): Predictable {
  if (m.isCombo) return { ok: false, reason: "combo-market" };
  if (!OPEN_STATUSES.has(m.status)) return { ok: false, reason: "not-open" };
  const untilClose = m.closeTimeMs - w.nowMs;
  if (untilClose < w.minCloseInMs) return { ok: false, reason: "closes-too-soon" };
  if (untilClose > w.maxCloseInMs) return { ok: false, reason: "closes-too-late" };
  if (m.yesPriceBps === null || m.spreadBps === null) return { ok: false, reason: "no-reliable-price" };
  if (m.yesPriceBps < MIN_MARKET_PRICE_BPS || m.yesPriceBps > MAX_MARKET_PRICE_BPS) {
    return { ok: false, reason: "price-out-of-range" };
  }
  if (m.spreadBps > w.maxSpreadBps) return { ok: false, reason: "spread-too-wide" };
  return { ok: true };
}

export interface ResolveOptions {
  /**
   * Also accept `determined`. Default false: only `finalized` counts, because the on-chain
   * result can be written once and never changed, and a determined market can still be
   * disputed or amended. Turning this on trades safety for speed.
   */
  acceptDetermined?: boolean;
}

/**
 * Outcome code to record on-chain (1 = yes, 2 = no), or null when the market must NOT be
 * resolved: not final, scalar, or empty result. Null markets are never scored.
 */
export function resolvedOutcome(m: Market, opts: ResolveOptions = {}): 1 | 2 | null {
  const final = m.status === "finalized" || (opts.acceptDetermined === true && m.status === "determined");
  if (!final) return null;
  if (m.result === "yes") return OUTCOME_YES;
  if (m.result === "no") return OUTCOME_NO;
  return null;
}

/** 32-byte on-chain market key: sha256("kalshi:" + ticker). Same input, same key, always. */
export function marketHash(m: Pick<Market, "source" | "id">): Uint8Array {
  return new Uint8Array(createHash("sha256").update(`${m.source}:${m.id}`).digest());
}

export function marketHashHex(m: Pick<Market, "source" | "id">): string {
  return Buffer.from(marketHash(m)).toString("hex");
}
