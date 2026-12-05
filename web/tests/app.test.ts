// End-to-end checks of the web app's server side: the built app runs against stand-in Solana and Kalshi services
// (tests/standins.ts) and is driven over HTTP exactly as a browser would drive it.
// Run with `npm test` after `npm run build`.
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import net from "node:net";
import { after, before, describe, test } from "node:test";
import { ComputeBudgetProgram, Keypair, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
import bs58 from "bs58";
import { SignJWT, exportSPKI, generateKeyPair } from "jose";
import { PROGRAM_ID, commitIx, passportPda, predictionPda, registerIx, resolveIx, scoreIx } from "../lib/program";
import { fixtureOf, groupOf } from "../lib/server";
import { hashOf, kalshiMarket, registerTicker, resolveOnChain, setPassport, startStandins, state } from "./standins";

const APP_ID = "cmx62gkj300p50hjw0b8jiaur";
const oracle = Keypair.generate();
const disc = (name: string) => createHash("sha256").update(`global:${name}`).digest().subarray(0, 8);
const isIx = (data: Buffer, name: string) => data.subarray(0, 8).equals(disc(name));

let open = ""; // app with the sign-in check off
let gated = ""; // app with the sign-in check on
let standins: Awaited<ReturnType<typeof startStandins>>;
const children: ChildProcess[] = [];
let token: (o?: { aud?: string; exp?: number | string; key?: CryptoKey; sub?: string }) => Promise<string>;

const freePort = () => new Promise<number>((res) => { const s = net.createServer(); s.listen(0, () => { const p = (s.address() as net.AddressInfo).port; s.close(() => res(p)); }); });
async function startApp(env: Record<string, string>) {
  const port = await freePort();
  const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], { env: { ...process.env, ...env }, stdio: "ignore" });
  children.push(child);
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(`${base}/api/rules`)).status) return base; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("the app did not start");
}

let ipCounter = 0;
/** Each call comes from a fresh address unless one is given, so the per-address limiter does not link unrelated tests. */
async function call(base: string, path: string, body?: unknown, o: { ip?: string; token?: string; method?: string } = {}) {
  const res = await fetch(base + path, {
    method: o.method ?? (body === undefined ? "GET" : "POST"),
    headers: { "content-type": "application/json", "x-forwarded-for": o.ip ?? `10.0.${++ipCounter >> 8}.${ipCounter & 255}`, ...(o.token ? { authorization: `Bearer ${o.token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const type = res.headers.get("content-type") ?? "";
  return { status: res.status, headers: res.headers, json: type.includes("json") ? await res.json() : null, bytes: type.includes("json") ? null : Buffer.from(await res.arrayBuffer()) };
}
const txOf = (b64: string) => Transaction.from(Buffer.from(b64, "base64"));
const b64 = (tx: Transaction) => tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64");

before(async () => {
  if (!existsSync(".next/BUILD_ID")) throw new Error("Build the app first: npm run build");
  standins = await startStandins();
  standins.seedConfig(oracle.publicKey);
  const { publicKey, privateKey } = await generateKeyPair("ES256", { extractable: true });
  token = ({ aud = APP_ID, exp = "5m", key = privateKey, sub = "did:privy:tester" } = {}) =>
    new SignJWT({}).setProtectedHeader({ alg: "ES256" }).setIssuer("privy.io").setAudience(aud).setSubject(sub).setIssuedAt().setExpirationTime(exp).sign(key);

  const soccer = (a: string, b: string) => `If X is the result of the ${a} vs ${b} professional Premier League soccer game originally scheduled for Dec 9, then the market resolves to Yes.`;
  for (const m of [
    kalshiMarket("KXEPLGAME-26DEC09ARSCHE-ARS", { title: "Arsenal wins", rules_primary: soccer("Arsenal", "Chelsea") }),
    kalshiMarket("KXEPLGAME-26DEC09ARSCHE-CHE", { title: "Chelsea wins", rules_primary: soccer("Arsenal", "Chelsea") }),
    kalshiMarket("KXNHLGAME-26DEC09MINLA-MIN", { title: "Minnesota wins", rules_primary: "If Minnesota wins the Minnesota vs Los Angeles NHL game originally scheduled for Dec 9, 2026, then the market resolves to Yes." }),
    ...[1, 2, 3, 4, 5].map((k) => kalshiMarket(`KXSBUXFT-26DEC09-T${k}`, { title: `Will Starbucks Foot Traffic be above ${100 + k}?`, volume_fp: `${5000 + k}.00` })),
    kalshiMarket("KXWIDE-26DEC09-A", { yes_bid_dollars: "0.3000", yes_ask_dollars: "0.6000" }),
    kalshiMarket("KXTHIN-26DEC09-A", { volume_fp: "12.00" }),
    kalshiMarket("KXSOON-26DEC09-A", { close_time: new Date(Date.now() + 10 * 60_000).toISOString() }),
    kalshiMarket("KXSURE-26DEC09-A", { yes_bid_dollars: "0.9700", yes_ask_dollars: "0.9900" }),
    kalshiMarket("KXDONE-26DEC09-A"),
    kalshiMarket("KXTAKEN-26DEC09-A"),
  ]) state.markets.set(m.ticker, m);
  resolveOnChain("KXDONE-26DEC09-A", 1);

  const env = { ORACLE_KEYPAIR_JSON: JSON.stringify([...oracle.secretKey]), RPC_URL: standins.rpcUrl, KALSHI_BASE: standins.kalshiUrl, PRIVY_VERIFICATION_KEY: "" };
  [open, gated] = await Promise.all([startApp(env), startApp({ ...env, PRIVY_VERIFICATION_KEY: await exportSPKI(publicKey) })]);
});

after(() => {
  children.forEach((c) => c.kill());
  standins?.close();
});

describe("market list", () => {
  test("names the section and the match, and reads the tier rules from the chain", async () => {
    assert.equal(groupOf("EPLGAME", null), "Soccer");
    assert.equal(groupOf("ELECTRONICSADS", null), "Economy"); // not Politics, despite containing "ELECT"
    assert.equal(groupOf("SBUXFT", null), "Economy");
    assert.equal(groupOf("NHLTOTAL", null), "Ice hockey");
    assert.equal(groupOf("NOBODYKNOWS", "If the men's college basketball game ..."), "Basketball");
    assert.equal(groupOf("NOBODYKNOWS", null), "More markets");
    assert.equal(fixtureOf("If Minnesota wins the Minnesota vs Los Angeles NHL game originally scheduled"), "Minnesota vs Los Angeles");
    assert.equal(fixtureOf("If UC Riverside wins by more than 6.5 points in the UC Riverside vs UC Irvine men's college basketball game"), "UC Riverside vs UC Irvine");
    assert.equal(fixtureOf("If Tie is the result of the Barcelona vs Celta Vigo professional La Liga soccer game"), "Barcelona vs Celta Vigo");
    assert.equal(fixtureOf("Will Walmart Foot Traffic be above 99?"), null);
    const rules = await call(open, "/api/rules");
    assert.deepEqual(rules.json, { minScored: 10, tierBps: [300, 800, 1500] });
  });

  test("offers only markets that are a fair opponent, at most three per event", async () => {
    const { status, json } = await call(open, "/api/markets");
    assert.equal(status, 200);
    const tickers: string[] = json.markets.map((m: any) => m.ticker);
    for (const bad of ["KXWIDE-26DEC09-A", "KXTHIN-26DEC09-A", "KXSOON-26DEC09-A", "KXSURE-26DEC09-A"]) assert.ok(!tickers.includes(bad), `${bad} should not be offered`);
    assert.equal(tickers.filter((t) => t.startsWith("KXSBUXFT-")).length, 3);
    const ars = json.markets.find((m: any) => m.ticker === "KXEPLGAME-26DEC09ARSCHE-ARS");
    assert.equal(ars.group, "Soccer");
    assert.equal(ars.context, "Arsenal vs Chelsea");
    assert.equal(json.markets.find((m: any) => m.ticker === "KXNHLGAME-26DEC09MINLA-MIN").context, "Minnesota vs Los Angeles");
  });

  test("rejects a malformed market name", async () => {
    assert.equal((await call(open, "/api/market?ticker=has%20space")).status, 400);
  });
});

describe("asking for a call to sign", () => {
  const user = Keypair.generate();

  test("returns a transaction only the user can complete, carrying the price and the slot it was read at", async () => {
    const { status, json } = await call(open, "/api/commit", { ticker: "KXEPLGAME-26DEC09ARSCHE-ARS", prob: 30, user: user.publicKey.toBase58() });
    assert.equal(status, 200);
    const tx = txOf(json.transaction);
    assert.ok(tx.feePayer!.equals(oracle.publicKey));
    assert.equal(tx.instructions.length, 2);
    assert.ok(tx.instructions.every((ix) => ix.programId.equals(PROGRAM_ID)));
    assert.ok(isIx(tx.instructions[0]!.data, "register_market"));
    const d = tx.instructions[1]!.data;
    assert.ok(isIx(d, "commit_prediction"));
    assert.ok(d.subarray(8, 40).equals(hashOf("KXEPLGAME-26DEC09ARSCHE-ARS")));
    assert.equal(d.readUInt16LE(40), 3000);
    assert.equal(d.readUInt16LE(42), 4100); // midpoint of 40 and 42 cents
    assert.equal(Number(d.readBigUInt64LE(44)), state.slot);
    const sig = (k: PublicKey) => tx.signatures.find((s) => s.publicKey.equals(k))!.signature;
    assert.ok(sig(oracle.publicKey), "the oracle has signed");
    assert.equal(sig(user.publicKey), null, "the user has not");
    assert.ok(tx.verifySignatures(false), "the oracle's signature is valid");
  });

  test("refuses bad input and markets that cannot be called", async () => {
    const u = user.publicKey.toBase58();
    assert.equal((await call(open, "/api/commit", { ticker: "KXEPLGAME-26DEC09ARSCHE-ARS", prob: 0, user: u })).status, 400);
    assert.equal((await call(open, "/api/commit", { ticker: "KXEPLGAME-26DEC09ARSCHE-ARS", prob: 100, user: u })).status, 400);
    assert.equal((await call(open, "/api/commit", { ticker: "KXEPLGAME-26DEC09ARSCHE-ARS", prob: 12.5, user: u })).status, 400);
    assert.equal((await call(open, "/api/commit", { ticker: "KXEPLGAME-26DEC09ARSCHE-ARS", prob: 30, user: "not-an-address" })).status, 400);
    for (const t of ["KXWIDE-26DEC09-A", "KXTHIN-26DEC09-A", "KXSOON-26DEC09-A", "KXSURE-26DEC09-A"]) assert.equal((await call(open, "/api/commit", { ticker: t, prob: 30, user: u })).status, 409, t);
    const done = await call(open, "/api/commit", { ticker: "KXDONE-26DEC09-A", prob: 30, user: u });
    assert.equal(done.status, 409);
    assert.match(done.json.error, /already has a result/);
  });

  test("refuses a second call on the same market", async () => {
    state.accounts.set(predictionPda(user.publicKey, hashOf("KXTAKEN-26DEC09-A")).toBase58(), Buffer.alloc(94));
    const r = await call(open, "/api/commit", { ticker: "KXTAKEN-26DEC09-A", prob: 30, user: user.publicKey.toBase58() });
    assert.equal(r.status, 409);
    assert.match(r.json.error, /already made a call/);
  });

  test("stops when the oracle is nearly out of fees", async () => {
    state.balance = 1_000;
    const r = await call(open, "/api/commit", { ticker: "KXEPLGAME-26DEC09ARSCHE-CHE", prob: 30, user: user.publicKey.toBase58() });
    state.balance = 1_000_000_000;
    assert.equal(r.status, 503);
  });

  test("limits how fast one address can ask", async () => {
    const body = { ticker: "KXEPLGAME-26DEC09ARSCHE-CHE", prob: 30, user: Keypair.generate().publicKey.toBase58() };
    const codes: number[] = [];
    for (let i = 0; i < 9; i++) codes.push((await call(open, "/api/commit", body, { ip: "10.9.9.9" })).status);
    assert.deepEqual(codes, [200, 200, 200, 200, 200, 200, 200, 200, 429]);
  });
});

describe("sign-in check", () => {
  const body = () => ({ ticker: "KXEPLGAME-26DEC09ARSCHE-ARS", prob: 30, user: Keypair.generate().publicKey.toBase58() });

  test("is off when no key is configured", async () => {
    assert.equal((await call(open, "/api/commit", body())).status, 200);
  });

  test("turns away anyone without a valid sign-in for this app", async () => {
    const stranger = await generateKeyPair("ES256");
    assert.equal((await call(gated, "/api/commit", body())).status, 401);
    assert.equal((await call(gated, "/api/commit", body(), { token: "not.a.token" })).status, 401);
    assert.equal((await call(gated, "/api/commit", body(), { token: await token({ aud: "some-other-app" }) })).status, 401);
    assert.equal((await call(gated, "/api/commit", body(), { token: await token({ exp: Math.floor(Date.now() / 1000) - 60 }) })).status, 401);
    assert.equal((await call(gated, "/api/commit", body(), { token: await token({ key: stranger.privateKey }) })).status, 401);
  });

  test("lets a signed-in person through, up to six calls a minute", async () => {
    const t = await token({ sub: "did:privy:busy" });
    const codes: number[] = [];
    for (let i = 0; i < 7; i++) codes.push((await call(gated, "/api/commit", body(), { token: t })).status);
    assert.deepEqual(codes, [200, 200, 200, 200, 200, 200, 429]);
  });
});

describe("sending a signed call", () => {
  const user = Keypair.generate();
  const hash = hashOf("KXEPLGAME-26DEC09ARSCHE-ARS");
  const blockhash = bs58.encode(Buffer.alloc(32, 9));
  const fresh = (payer = oracle.publicKey) => new Transaction({ feePayer: payer, blockhash, lastValidBlockHeight: 5000 })
    .add(registerIx(oracle.publicKey, hash, "KXEPLGAME-26DEC09ARSCHE-ARS"))
    .add(commitIx(user.publicKey, oracle.publicKey, hash, 3000, 4100, state.slot));

  test("broadcasts a transaction this app built and both parties signed", async () => {
    const tx = fresh();
    tx.sign(oracle, user);
    const before = state.sent.length;
    const r = await call(open, "/api/submit", { transaction: b64(tx) });
    assert.equal(r.status, 200);
    assert.equal(r.json.signature, bs58.encode(tx.signature!));
    assert.equal(state.sent.length, before + 1);
  });

  test("refuses anything else", async () => {
    const before = state.sent.length;
    const unsigned = fresh();
    unsigned.partialSign(oracle);
    assert.equal((await call(open, "/api/submit", { transaction: b64(unsigned) })).status, 400, "user signature missing");

    const tampered = fresh();
    tampered.sign(oracle, user);
    tampered.instructions[1]!.data.writeUInt16LE(9900, 40); // change the call after the oracle signed
    assert.equal((await call(open, "/api/submit", { transaction: b64(tampered) })).status, 400, "changed after signing");

    const otherPayer = fresh(user.publicKey);
    otherPayer.sign(user, oracle);
    assert.equal((await call(open, "/api/submit", { transaction: b64(otherPayer) })).status, 400, "fee payer is not the oracle");

    const drain = new Transaction({ feePayer: oracle.publicKey, blockhash, lastValidBlockHeight: 5000 }).add(SystemProgram.transfer({ fromPubkey: oracle.publicKey, toPubkey: user.publicKey, lamports: 1 }));
    drain.sign(oracle);
    assert.equal((await call(open, "/api/submit", { transaction: b64(drain) })).status, 400, "instruction for another program");

    const three = fresh().add(scoreIx(user.publicKey, hash));
    three.sign(oracle, user);
    assert.equal((await call(open, "/api/submit", { transaction: b64(three) })).status, 400, "too many instructions");

    assert.equal((await call(open, "/api/submit", { transaction: "!!!!" })).status, 400);
    assert.equal(state.sent.length, before, "nothing was broadcast");
  });

  test("explains a call that landed too late", async () => {
    const tx = fresh();
    tx.sign(oracle, user);
    state.sendError = "Transaction simulation failed: Error processing Instruction 1: custom program error: 0x177a";
    const r = await call(open, "/api/submit", { transaction: b64(tx) });
    assert.equal(r.status, 409);
    assert.match(r.json.error, /too long/);
  });
});

describe("recording results", () => {
  const people = (n: number) => [...Array(n)].map(() => Keypair.generate().publicKey);
  function scenario(ticker: string, kalshi: Record<string, unknown>, users: PublicKey[]) {
    state.markets.set(ticker, kalshiMarket(ticker, kalshi));
    registerTicker(ticker);
    for (const user of users) state.predictions.push({ user, ticker, probBps: 3000, priceBps: 4100, scored: false });
  }
  const sentSince = (n: number) => state.sent.slice(n).map((tx) => tx.instructions.filter((ix) => !ix.programId.equals(ComputeBudgetProgram.programId)));

  test("writes a finalized result and scores everyone waiting on it, in batches", async () => {
    const users = people(7);
    scenario("KXFINALYES-26DEC02-A", { status: "finalized", result: "yes" }, users);
    const n = state.sent.length;
    const r = await call(open, "/api/settle", { address: users[0]!.toBase58() });
    assert.deepEqual(r.json, { resolved: 1, scored: 7, checked: 1 });
    const txs = sentSince(n);
    assert.equal(txs.length, 2);
    assert.ok(txs[0]![0]!.data.equals(resolveIx(oracle.publicKey, hashOf("KXFINALYES-26DEC02-A"), 1).data), "first instruction records YES");
    assert.equal(txs[0]!.length, 6); // the result plus five scores
    assert.equal(txs[1]!.length, 2);
    const scored = [...txs[0]!.slice(1), ...txs[1]!].map((ix) => { assert.ok(isIx(ix.data, "score_prediction")); return ix.keys.map((k) => k.pubkey.toBase58()); });
    for (const u of users) assert.ok(scored.some((keys) => keys.includes(passportPda(u).toBase58())), "every waiting forecaster is scored");
    for (const tx of state.sent.slice(n)) { assert.ok(tx.feePayer!.equals(oracle.publicKey)); assert.ok(tx.verifySignatures(true)); }
  });

  test("records NO as NO", async () => {
    const users = people(1);
    scenario("KXFINALNO-26DEC02-A", { status: "finalized", result: "no" }, users);
    const n = state.sent.length;
    const r = await call(open, "/api/settle", { address: users[0]!.toBase58() });
    assert.equal(r.json.resolved, 1);
    assert.ok(sentSince(n)[0]![0]!.data.equals(resolveIx(oracle.publicKey, hashOf("KXFINALNO-26DEC02-A"), 2).data));
  });

  test("writes nothing for a market that is still open, not final, or has no yes/no result", async () => {
    for (const [ticker, kalshi] of [
      ["KXSTILLOPEN-26DEC02-A", { status: "active", result: "" }],
      ["KXDETERMINED-26DEC02-A", { status: "determined", result: "yes" }],
      ["KXSCALAR-26DEC02-A", { status: "finalized", result: "scalar" }],
      ["KXVOID-26DEC02-A", { status: "finalized", result: "" }],
    ] as const) {
      const users = people(1);
      scenario(ticker, kalshi, users);
      const n = state.sent.length;
      const r = await call(open, "/api/settle", { address: users[0]!.toBase58() });
      assert.deepEqual(r.json, { resolved: 0, scored: 0, checked: 1 }, ticker);
      assert.equal(state.sent.length, n, `${ticker}: nothing sent`);
    }
  });

  test("only scores when the result is already on-chain", async () => {
    const users = people(2);
    scenario("KXALREADY-26DEC02-A", { status: "finalized", result: "yes" }, users);
    resolveOnChain("KXALREADY-26DEC02-A", 1);
    const n = state.sent.length;
    const r = await call(open, "/api/settle", { address: users[0]!.toBase58() });
    assert.deepEqual(r.json, { resolved: 0, scored: 2, checked: 1 });
    assert.ok(sentSince(n).flat().every((ix) => isIx(ix.data, "score_prediction")));
  });

  test("does not repeat itself straight away, and rejects a bad address", async () => {
    const users = people(1);
    scenario("KXTWICE-26DEC02-A", { status: "finalized", result: "yes" }, users);
    await call(open, "/api/settle", { address: users[0]!.toBase58() });
    const again = await call(open, "/api/settle", { address: users[0]!.toBase58() });
    assert.equal(again.json.skipped, "cooldown");
    assert.equal((await call(open, "/api/settle", { address: "nope" })).status, 400);
  });
});

describe("share card and pages", () => {
  const holder = Keypair.generate().publicKey;

  test("draws a passport card as a PNG", async () => {
    setPassport(holder, 12, 1240, 2);
    const r = await call(open, `/api/card?address=${holder.toBase58()}&c=3`);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("content-type"), "image/png");
    assert.ok(r.bytes!.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])));
    assert.ok(r.bytes!.length > 10_000);
    const dl = await call(open, `/api/card?address=${holder.toBase58()}&dl=1`);
    assert.match(dl.headers.get("content-disposition") ?? "", /attachment/);
    assert.equal((await call(open, "/api/card")).status, 200); // the app's own card
    assert.equal((await call(open, "/api/card?address=nope")).status, 400);
  });

  test("puts the card in a shared passport link's preview", async () => {
    const html = await (await fetch(`${open}/passport/${holder.toBase58()}?c=3`)).text();
    assert.match(html, new RegExp(`og:image" content="[^"]*/api/card\\?address=${holder.toBase58()}&amp;c=3"`));
    assert.match(html, /twitter:card" content="summary_large_image"/);
    const odd = await (await fetch(`${open}/passport/${holder.toBase58()}?c=99`)).text();
    assert.doesNotMatch(odd, /api\/card\?address=[^"]*c=/, "an unknown creature number is dropped from the picture link");
  });

  test("finds the transaction that stamped a call, and the one that scored it", async () => {
    const t = "KXEPLGAME-26DEC09ARSCHE-ARS";
    const account = predictionPda(holder, hashOf(t)).toBase58();
    const path = `/api/call?address=${holder.toBase58()}&ticker=${t}`;
    assert.deepEqual((await call(open, path)).json, { account, stamped: null, scored: null }, "a call nobody made has no transactions");
    state.history.set(account, [{ signature: "stampSig", blockTime: 1_796_000_000, err: null }]);
    assert.deepEqual((await call(open, path)).json, { account, stamped: { signature: "stampSig", at: 1_796_000_000 }, scored: null });
    state.history.set(account, [{ signature: "scoreSig", blockTime: 1_796_090_000, err: null }, { signature: "failedSig", blockTime: 1_796_050_000, err: { InstructionError: [0, "Custom"] } }, { signature: "stampSig", blockTime: 1_796_000_000, err: null }]);
    assert.deepEqual((await call(open, path)).json, { account, stamped: { signature: "stampSig", at: 1_796_000_000 }, scored: { signature: "scoreSig", at: 1_796_090_000 } }, "the oldest is the stamp, the newest the score, and a failed attempt is ignored");
    assert.equal((await call(open, "/api/call?address=nope&ticker=" + t)).status, 400);
    assert.equal((await call(open, `/api/call?address=${holder.toBase58()}&ticker=bad%20one`)).status, 400);
  });

  test("serves every page", async () => {
    for (const path of ["/", "/how", "/board", "/passport", `/predict/KXEPLGAME-26DEC09ARSCHE-ARS`, `/passport/${holder.toBase58()}/call/KXEPLGAME-26DEC09ARSCHE-ARS`]) assert.equal((await fetch(open + path)).status, 200, path);
    assert.match(await (await fetch(`${open}/how`)).text(), /Can my tier go down\?/);
  });
});
