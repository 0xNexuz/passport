import { describe, expect, it } from "vitest";
import {
  DEFAULT_WINDOW,
  dollarsToBps,
  isPredictable,
  marketHash,
  marketHashHex,
  normalizeKalshiMarket,
  parseFp,
  parseTimeMs,
  resolvedOutcome,
  type Market,
  type PredictWindow,
} from "./kalshi";
import realOpen from "./fixtures/kalshi-open-real.json";
import realSettled from "./fixtures/kalshi-settled-real.json";

// FIXTURES are built from Kalshi's documented schema. They are NOT real API responses.
const NOW = Date.parse("2026-12-02T12:00:00Z");
const win: PredictWindow = { nowMs: NOW, ...DEFAULT_WINDOW };
const hours = (h: number) => new Date(NOW + h * 3_600_000).toISOString();

const raw = (over: Record<string, unknown> = {}) => ({
  ticker: "KXTEST-26DEC03-T1",
  title: "Deprecated title",
  yes_sub_title: "Will the test pass?",
  status: "active",
  close_time: hours(24),
  yes_bid_dollars: "0.4000",
  yes_ask_dollars: "0.4400",
  volume_fp: "5000",
  result: "",
  ...over,
});

const market = (over: Record<string, unknown> = {}): Market => {
  const m = normalizeKalshiMarket(raw(over));
  if (!m) throw new Error("fixture failed to normalize");
  return m;
};

describe("dollarsToBps", () => {
  it("parses dollar strings and numbers", () => {
    expect(dollarsToBps("0.4200")).toBe(4200);
    expect(dollarsToBps(0.5)).toBe(5000);
    expect(dollarsToBps("1")).toBe(10000);
    expect(dollarsToBps("0")).toBe(0);
  });
  it("fails closed on anything odd", () => {
    for (const bad of ["", "  ", "abc", "NaN", "-0.1", "1.01", "52", null, undefined, {}, [], true]) {
      expect(dollarsToBps(bad)).toBeNull();
    }
  });
});

describe("normalizeKalshiMarket", () => {
  it("maps a normal market", () => {
    const m = market();
    expect(m).toMatchObject({
      source: "kalshi",
      id: "KXTEST-26DEC03-T1",
      title: "Will the test pass?",
      status: "active",
      yesPriceBps: 4200,
      spreadBps: 400,
      result: "",
    });
    expect(m.closeTimeMs).toBe(NOW + 24 * 3_600_000);
  });
  it("rejects non-objects and missing required fields", () => {
    for (const bad of [null, undefined, 5, "x", []]) expect(normalizeKalshiMarket(bad)).toBeNull();
    for (const key of ["ticker", "status", "close_time"]) {
      expect(normalizeKalshiMarket(raw({ [key]: undefined }))).toBeNull();
      expect(normalizeKalshiMarket(raw({ [key]: "" }))).toBeNull();
    }
    expect(normalizeKalshiMarket(raw({ close_time: "not a date" }))).toBeNull();
  });
  it("rejects an unknown result value", () => {
    expect(normalizeKalshiMarket(raw({ result: "maybe" }))).toBeNull();
    expect(normalizeKalshiMarket(raw({ result: 1 }))).toBeNull();
  });
  it("treats a missing result as empty", () => {
    expect(market({ result: undefined }).result).toBe("");
  });
  it("gives no price for one-sided, zero-bid or crossed quotes", () => {
    for (const over of [
      { yes_bid_dollars: undefined },
      { yes_ask_dollars: undefined },
      { yes_bid_dollars: "0.0000" },
      { yes_bid_dollars: "0.6000", yes_ask_dollars: "0.5000" },
      { yes_bid_dollars: "garbage" },
    ]) {
      const m = market(over);
      expect(m.yesPriceBps).toBeNull();
      expect(m.spreadBps).toBeNull();
    }
  });
  it("falls back to title then ticker for the display title", () => {
    expect(market({ yes_sub_title: undefined }).title).toBe("Deprecated title");
    expect(market({ yes_sub_title: undefined, title: undefined }).title).toBe("KXTEST-26DEC03-T1");
  });
});

describe("isPredictable", () => {
  it("accepts a healthy market", () => {
    expect(isPredictable(market(), win)).toEqual({ ok: true });
    expect(isPredictable(market({ status: "open" }), win)).toEqual({ ok: true });
  });
  it("flags and rejects combo markets, and not plain ones", () => {
    expect(market().isCombo).toBe(false);
    expect(market({ mve_collection_ticker: "" }).isCombo).toBe(false);
    const combo = market({ mve_collection_ticker: "KXMVECROSSCATEGORY" });
    expect(combo.isCombo).toBe(true);
    expect(isPredictable(combo, win)).toEqual({ ok: false, reason: "combo-market" });
  });
  it.each([
    ["not-open", { status: "closed" }],
    ["not-open", { status: "determined" }],
    ["closes-too-soon", { close_time: hours(0.5) }],
    ["closes-too-soon", { close_time: hours(-1) }],
    ["closes-too-late", { close_time: hours(200) }],
    ["no-reliable-price", { yes_bid_dollars: "0" }],
    ["price-out-of-range", { yes_bid_dollars: "0.0100", yes_ask_dollars: "0.0300" }],
    ["price-out-of-range", { yes_bid_dollars: "0.9700", yes_ask_dollars: "0.9900" }],
    ["spread-too-wide", { yes_bid_dollars: "0.3000", yes_ask_dollars: "0.5000" }],
  ])("rejects: %s", (reason, over) => {
    expect(isPredictable(market(over), win)).toEqual({ ok: false, reason });
  });
  it("price bounds are inclusive at exactly 5% and 95%", () => {
    expect(isPredictable(market({ yes_bid_dollars: "0.0400", yes_ask_dollars: "0.0600" }), win).ok).toBe(true);
    expect(isPredictable(market({ yes_bid_dollars: "0.9400", yes_ask_dollars: "0.9600" }), win).ok).toBe(true);
  });
  it("window edges are inclusive", () => {
    expect(isPredictable(market({ close_time: hours(1) }), win).ok).toBe(true);
    expect(isPredictable(market({ close_time: hours(72) }), win).ok).toBe(true);
  });
});

describe("resolvedOutcome", () => {
  it("maps finalized yes/no to on-chain codes", () => {
    expect(resolvedOutcome(market({ status: "finalized", result: "yes" }))).toBe(1);
    expect(resolvedOutcome(market({ status: "finalized", result: "no" }))).toBe(2);
  });
  it("never resolves non-final, scalar or empty markets", () => {
    for (const status of ["active", "closed", "determined", "disputed", "amended", "initialized"]) {
      expect(resolvedOutcome(market({ status, result: "yes" }))).toBeNull();
    }
    expect(resolvedOutcome(market({ status: "finalized", result: "scalar" }))).toBeNull();
    expect(resolvedOutcome(market({ status: "finalized", result: "" }))).toBeNull();
  });
  it("accepts determined only when asked", () => {
    const m = market({ status: "determined", result: "no" });
    expect(resolvedOutcome(m)).toBeNull();
    expect(resolvedOutcome(m, { acceptDetermined: true })).toBe(2);
    expect(resolvedOutcome(market({ status: "disputed", result: "no" }), { acceptDetermined: true })).toBeNull();
  });
});

describe("real Kalshi samples (captured by the repo owner on 2026-12-01; long text fields trimmed)", () => {
  const open = normalizeKalshiMarket(realOpen);
  const before = (iso: string): PredictWindow => ({ nowMs: Date.parse(iso), ...DEFAULT_WINDOW });

  it("normalizes the real open market", () => {
    expect(open).not.toBeNull();
    expect(open).toMatchObject({
      id: "KXLIGMAGGAME-26DEC011430AMIANG-ANG",
      title: "Angers Ducs",
      status: "active",
      yesPriceBps: 7150,
      spreadBps: 2100,
      result: "",
      isCombo: false,
      volumeFp: 7.78,
      openInterestFp: 7.78,
    });
  });
  it("uses the earlier expected expiration, not the later close_time", () => {
    expect(open!.closeTimeMs).toBe(Date.parse("2026-12-03T19:30:00Z"));
    expect(open!.endsAtMs).toBe(Date.parse("2026-12-01T22:30:00Z"));
    expect(open!.startsAtMs).toBe(Date.parse("2026-12-01T22:30:00Z"));
  });
  it("is rejected as illiquid, for its wide spread without a volume floor, and later once the game is near", () => {
    expect(isPredictable(open!, before("2026-12-01T20:00:00Z"))).toEqual({ ok: false, reason: "illiquid" });
    expect(isPredictable(open!, { ...before("2026-12-01T20:00:00Z"), minVolumeFp: 0 })).toEqual({
      ok: false,
      reason: "spread-too-wide",
    });
    expect(isPredictable(open!, before("2026-12-01T22:00:00Z"))).toEqual({ ok: false, reason: "closes-too-soon" });
  });
  it("would be accepted with a looser spread limit, and rejected as illiquid with a volume floor", () => {
    const loose = { ...before("2026-12-01T20:00:00Z"), maxSpreadBps: 5_000, minVolumeFp: 0 };
    expect(isPredictable(open!, loose)).toEqual({ ok: true });
    expect(isPredictable(open!, { ...loose, minVolumeFp: 10 })).toEqual({ ok: false, reason: "illiquid" });
  });
  it("maps the real finalized 'no' result to outcome 2", () => {
    const settled = normalizeKalshiMarket({ ...realSettled, yes_bid_dollars: "0.01", yes_ask_dollars: "0.02" });
    expect(settled).not.toBeNull();
    expect(resolvedOutcome(settled!)).toBe(2);
  });
});

describe("end time, event start and liquidity", () => {
  it("uses the earlier of close_time and expected_expiration_time", () => {
    const early = market({ close_time: hours(24), expected_expiration_time: hours(0.5) });
    expect(early.endsAtMs).toBe(NOW + 0.5 * 3_600_000);
    expect(isPredictable(early, win)).toEqual({ ok: false, reason: "closes-too-soon" });
  });
  it("ignores an expected expiration later than close_time", () => {
    const m = market({ close_time: hours(24), expected_expiration_time: hours(100) });
    expect(m.endsAtMs).toBe(NOW + 24 * 3_600_000);
    expect(isPredictable(m, win).ok).toBe(true);
  });
  it("ignores an unparseable expected expiration", () => {
    expect(market({ expected_expiration_time: "soon" }).endsAtMs).toBe(NOW + 24 * 3_600_000);
  });
  it("rejects events that started or start within the lead time", () => {
    for (const h of [-2, 0, 0.5]) {
      expect(isPredictable(market({ occurrence_datetime: hours(h) }), win)).toEqual({
        ok: false,
        reason: "event-started-or-imminent",
      });
    }
    expect(isPredictable(market({ occurrence_datetime: hours(3) }), win).ok).toBe(true);
  });
  it("applies the volume floor only when set, and fails closed on unknown volume", () => {
    const withVol = { ...win, minVolumeFp: 10 };
    expect(isPredictable(market({ volume_fp: "50" }), withVol).ok).toBe(true);
    expect(isPredictable(market({ volume_fp: "10" }), withVol).ok).toBe(true);
    expect(isPredictable(market({ volume_fp: "9.99" }), withVol)).toEqual({ ok: false, reason: "illiquid" });
    expect(isPredictable(market({ volume_fp: undefined }), withVol)).toEqual({ ok: false, reason: "illiquid" });
    expect(isPredictable(market({ volume_fp: undefined }), win)).toEqual({ ok: false, reason: "illiquid" });
    expect(isPredictable(market({ volume_fp: undefined }), { ...win, minVolumeFp: 0 }).ok).toBe(true);
  });
  it("parseFp and parseTimeMs fail closed", () => {
    for (const bad of [undefined, null, "", " ", "x", "-1", 5, {}]) expect(parseFp(bad)).toBeNull();
    expect(parseFp("7.78")).toBe(7.78);
    expect(parseFp("0")).toBe(0);
    for (const bad of [undefined, null, "", "nope", 5]) expect(parseTimeMs(bad)).toBeNull();
    expect(parseTimeMs("2026-12-01T22:30:00Z")).toBe(Date.parse("2026-12-01T22:30:00Z"));
  });
});

describe("marketHash", () => {
  it("is 32 bytes and deterministic", () => {
    const m = market();
    expect(marketHash(m)).toHaveLength(32);
    expect(marketHashHex(m)).toBe(marketHashHex(market()));
    expect(marketHashHex(m)).toMatch(/^[0-9a-f]{64}$/);
  });
  it("differs per ticker, including a trailing space", () => {
    expect(marketHashHex({ source: "kalshi", id: "A" })).not.toBe(marketHashHex({ source: "kalshi", id: "B" }));
    expect(marketHashHex({ source: "kalshi", id: "A" })).not.toBe(marketHashHex({ source: "kalshi", id: "A " }));
  });
  it("matches sha256('kalshi:A') computed independently with sha256sum", () => {
    expect(marketHashHex({ source: "kalshi", id: "A" })).toBe(
      "baaa1fcfd99eca273bff9fc047b4eb9dd2bf34661af6aec628df2a0c73ef8767",
    );
  });
});
