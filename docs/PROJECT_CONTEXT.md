# Project Context: Forecaster Passport

Durable state for recovery. Update after material progress. Never store secrets.

## Project Identity
- Name: Forecaster Passport (working name)
- Owner: Eleazar (GitHub 0xNexuz, commit email elikrypttt@gmail.com)
- Repo: local only at /home/claude/passport; no remote yet
- Direction: PROPOSED by Claude, chosen by Eleazar ("passport"); build authorized Dec 1 ("yea you can do ahead")

## Git State
- Branch: main
- Commits are authored by 0xNexuz with no Claude/Co-Authored-By trailers (owner rule)
- Push/deploy/submit: NOT authorized

## Hackathon Context (verified live Dec 1 2026)
- Solana Perps & Prediction Markets, hackathons.solana.com
- Main pool $50k (six places $9.9k, $9k, $8.5k, $8k, $7.5k, $7.1k) + $1k pm-AMM bounty (ignored). The earlier "$101k, 50/30/20" figure was outdated.
- Submissions close Tue Dec 8 4:00pm ET = 10:00 PM Lagos; late not accepted; edits allowed until close
- Must be built during the hackathon; disclose open-source components; need at least one link (plan repo + live demo + video)
- Judging 1–10: real user and problem, working end-to-end demo, reason to be on Solana, execution quality
- Last count seen: 1,126 registered, 19 submissions

## Strategic Decisions
- Score = Brier skill vs market price at commit time (copying the market earns 0)
- Max 3 mechanisms: skill-vs-market scoring, $0 practice + reality check, portable credential/share card
- Exclude markets priced <5% or >95%; reject predictions outside 1–99%
- Never backfill already-resolved markets (hindsight)

## Architecture Decisions (PLANNED unless noted)
- Next.js on Vercel + Anchor program `passport` + server routes as relayer/oracle (oracle co-signs commit, pays rent, records outcomes)
- PDAs: config ["config"], market ["market",hash], prediction ["pred",user,hash], passport ["passport",user]
- Instructions: initialize_config, commit_prediction, resolve_market, score_prediction (IMPLEMENTED, host-checked only)
- DFlow metadata API `dev-prediction-markets-api.dflow.net`; trade API `dev-quote-api.dflow.net` (UNVERIFIED live)

## Development Progress
- IMPLEMENTED + VERIFIED LOCAL: `crates/passport-math` (14 tests)
- IMPLEMENTED + VERIFIED LOCAL: `programs/passport` (SBF build + 22 LiteSVM tests pass on owner's machine); DEPLOYED to devnet Dec 2 (owner-reported)
- IMPLEMENTED: `scripts/spike-dflow.sh`, calibration example
- IMPLEMENTED + VERIFIED LOCAL: `packages/markets` Kalshi adapter (normalize, predictable filter, outcome mapping, market hash); 26 vitest tests on fixtures built from Kalshi's documented schema, NOT real responses
- Repo pushed to github.com/0xNexuz/passport (owner authorized push Dec 1)
- NOT IMPLEMENTED: program tests, app, oracle routes, share card, tier-gated trade, SDK, videos

## Verification
| Check | Result | Notes |
|---|---|---|
| `cargo test -p passport-math` | 14 passed | run Dec 1 |
| `cargo check -p passport` | passes | host only, not SBF |
| Calibration | SIMULATED | docs/calibration.txt; default min_scored raised 20→30 |
| anchor build / validator tests | NOT RUN | no anchor/solana in sandbox |
| DFlow live calls | NOT RUN | sandbox proxy blocks DFlow |
| `pnpm test` in packages/markets | 38 passed (re-run Dec 2) | documented-schema fixtures plus owner's real samples; tsc typecheck clean |
| Reachability from owner's WSL (Dec 1) | Kalshi 200 (both hosts), Polymarket 200, DFlow prod host 403 (needs key), Jupiter base 404 | DFlow dev host `dev-prediction-markets-api.dflow.net` does not resolve from his network (DNS) |
| Kalshi live response shape | VERIFIED for one open market; PARTIAL for settled (4 fields) | owner's samples saved in packages/markets/src/fixtures; adapter now at 38 passing tests |
| `cargo test -p passport-tests` (18 LiteSVM tests: happy path + attacks) | 18 passed | run by owner on his machine at commit 63bd515 after `anchor build` (output pasted Dec 2); not runnable in sandbox |
| Go/no-go: market supply (Dec 1, 20:37 Lagos) | PASSED | first 300 non-combo open markets closing within 48h: 128 pass price/spread/lead filters (more pages not fetched); liquidity filter not yet applied |
| Go/no-go: `anchor build` on owner's machine (Dec 1) | PASSED | anchor-cli 1.1.2, solana-cli 3.1.10; passport.so 230064 bytes, sha256 6665383b6ade389f781738c147ada8043855a05458c1f0a4d3cbf78b89c81aee at commit 6be0af6; IDL generated; keypair address matches declare_id |

Integration status: DFlow UNVERIFIED; Solana deployment PLANNED.

## Decision Log
- Dec 1: prize pool corrected from $101k to $51k after live fetch of official page
- Dec 1: tier default min_scored 20→30 after Monte Carlo showed ~12–22% luck rate at n=20
- Dec 1: demo config may use a lower min_scored on devnet, labelled as demo
- Dec 1: market data source changed from DFlow dev API to Kalshi public API (no key; reachable from owner's network). DFlow/Jupiter stay as the optional trade step. Reason: DFlow dev host unreachable from owner's network; Passport only needs prices and outcomes. Open: confirm whether the track rewards using DFlow specifically
- Dec 1: outcomes recorded only when Kalshi status is `finalized` (default), because `resolve_market` is write-once and `determined` markets can still be disputed or amended. `acceptDetermined` option exists; flip only if no market finalizes in time (owner decision)
- Dec 1: real sample showed `close_time` can be days after the real end (`expected_expiration_time`, `can_close_early`). Adapter uses the earlier of the two as the end, and rejects markets whose `occurrence_datetime` is past or within the 1h lead time (no in-play predictions)
- Dec 1: real sample had volume_fp 7.78 and a 0.01-size bid: thin quotes are weak benchmarks. Added `minVolumeFp` filter (default 0 = off) pending real volume distribution; unit of `_fp` fields UNVERIFIED
- Dec 1: program ID is C9U6SQGK8AkDGPZv3miYz7GZj7Pi795hiBrbWSztXZ8W (from owner's `anchor keys sync`; keypair lives only on his machine in target/deploy, gitignored)
- Dec 1: default minVolumeFp set to 1000 from owner's sample (169 tight-spread markets: 166 >=10, 163 >=100, 137 >=1000, 60 >=10000); unit of volume_fp still UNVERIFIED
- Dec 2: added admin-only `update_config` (oracle rotation + tier rules; not retroactive) with 3 new LiteSVM tests (21 total; the 3 new ones + byte check compile but are NOT yet run against the new build). Error `NotAdmin` = 6008
- Dec 2: `scripts/init-config.mjs` hand-encodes initialize_config; its bytes and config PDA match the Rust client output exactly (checked in sandbox). Devnet demo thresholds proposed: min_scored 10 (labelled demo; production default stays 30)
- Dec 2: owner's devnet wallet BRQNysPJ4W1QaerVcqwmUeVUFWexAd9wK8jAd6Xxtbc9 has 6.36 SOL; deploy awaiting owner running the commands
- Dec 2: DEPLOYED to devnet by owner (owner-reported output; sandbox cannot reach devnet RPC to confirm): program C9U6SQGK8AkDGPZv3miYz7GZj7Pi795hiBrbWSztXZ8W, upgrade authority + admin BRQNysPJ4W1QaerVcqwmUeVUFWexAd9wK8jAd6Xxtbc9, config FCbgTDpzzTUG7dPE6LvqWqYSiwgs8hvdTuxGu6Ehszw2, oracle 6nxLujFCQDDAzUABa6MiXzJwdtQiiLe2UdmzK31sDaau (key at ~/passport-oracle.json on his machine, funded 1 SOL), demo thresholds min_scored 10 / 300 / 800 / 1500. Init tx 5CvnpoPVpNfYXTDxd5mKZwx6eMARARnYFcXobBUfJtUfqkar6qi2yvPCedevR3RPvCsdHZqXRT8JUhSrWgahyBee. On-chain IDL upload failed (optional; skipped). 22 LiteSVM tests passed on the deployed build
- Dec 2: `scripts/lib.ts` (hand-encoded client; commit/resolve/score bytes and account lists match the Rust client exactly) and `scripts/cli.ts` (list/commit/resolve/show; typechecks; network paths NOT yet run). Commits are logged to data/commits.jsonl
- Dec 2 11:08 Lagos: FIRST REAL PREDICTION committed on devnet by owner via CLI (owner-reported): KXMLSSCORE-26DEC02STLLAFC-STL1LAFC1, owner 9.0% vs market 12.5%, tx 2er7aFGqtk5xZGc4S8mohZ3912sVsuHMcmFprdXRp68MWpDeTovhZbeMcHbgHVW17GzAekEYefyUAqEmLSU9nJC4. CLI list + commit paths now exercised live; resolve + show not yet. Log lives in data/commits.jsonl on owner's machine until pushed
- Dec 2: volume floor 1000 rejects ~88% of open markets in the morning (volume accumulates through the day); kept, since 47/1000 still pass
- Dec 2: hackathon page re-read: sponsor tracks are PREDICT pm-AMM ($1k) and Free RPC; DFlow is not named and no protocol is required. Open question on DFlow closed: Kalshi data + Solana program stands
- Dec 2: UI direction approved by owner (design canvas, 4 screens + brand board): editorial serif, pixel mascot Blip, passport booklet, leaderboard with guardrails (min resolved calls, 'early results', skill first). Guest-passport decision still open
- Dec 2: mag-build-standard audit run; findings and roadmap reflected in README. Top gaps: no resolved+scored evidence on devnet yet; web app and oracle server not built; hash-to-ticker mapping lives off-chain
- Dec 2: added LICENSE (MIT), CI workflow (maths, adapter, CLI types), logo/favicon
- Dec 2: owner decisions: Privy for sign-in (email for non-crypto users, external wallets for crypto users) instead of a browser-only guest wallet; pm-AMM track dropped; passports must update automatically; 3 testers ready (1 mobile, 2 desktop)
- Dec 2: added permissionless `register_market(hash, ticker)` (program verifies sha256('kalshi:'+ticker) == hash; MarketInfo PDA ['ticker', hash]; error InvalidTicker = 6009). CLI commit now registers + commits in one tx; `resolve` enumerates MarketInfo and Prediction accounts on-chain (no local log); `backfill` registers the 5 pre-registry tickers. 3 new LiteSVM tests + parity line compile but are NOT yet run on the SBF build; program upgrade on devnet NOT yet done
- Dec 2: `.github/workflows/resolver.yml` runs `cli.ts resolve` every 15 min when secret ORACLE_KEYPAIR_JSON is set (owner must add it; not yet run)
- Dec 2 12:38 Lagos: program UPGRADED on devnet by owner (26 LiteSVM tests passed on that build; upgrade tx 4jSmdkKLhYJ7xqvNCzGt4HqwYyo4XQJz3ur7nsZFrJu17n5fFZWxhSi4PWwcWrrGuHHCpUJRDsCnAPzzKBjKNGk8); 5 tickers backfilled on-chain; owner added secret ORACLE_KEYPAIR_JSON
- Dec 2: Resolver workflow run 46873389909 (manual dispatch) SUCCEEDED on a GitHub runner: it read 5 predictions and 5 registered markets from devnet and all 5 markets from Kalshi (none final yet). First check of devnet state not relying on the owner's terminal. Schedule now active every 15 min
- Dec 2: web app built in `web/` (Next.js 15.5, React 19, Privy react-auth 3.52; Privy App ID cmx62gkj300p50hjw0b8jiaur, public). Routes: /api/markets, /api/market, /api/commit (server builds + oracle partial-signs [register_market, commit_prediction]), /api/submit (verifies fee payer, program IDs and all signatures before broadcast), /api/passport, /api/board. Pages: /, /predict/[ticker], /passport, /passport/[address], /board. VERIFIED: tsc clean, `next build` passes, pages render and API error paths return clean JSON locally. NOT VERIFIED: any call to Kalshi/devnet from the app, Privy sign-in, embedded-wallet signing preserving the oracle signature. `web/lib/{kalshi,program}.ts` are byte-identical copies of the shared sources (CI enforces with cmp)
- Dec 2: owner approved Vercel hosting with a short memorable name; deploy itself still to be confirmed. Needs env ORACLE_KEYPAIR_JSON on Vercel (owner enters it) and the deployed domain added to Privy's allowed origins
- Dec 2 14:27 Lagos: web app DEPLOYED on Vercel (owner replied with the name `fcpst` to the deploy request). Team xreyys-projects, project prj_fl1EY6Nswl0RvKYCGihlzlVhFbsv, root `web`, production branch main, framework set to nextjs, Vercel Authentication limited to previews so the production link is public. Live at https://fcpst-xreyys-projects.vercel.app (fcpst.vercel.app and fcpass.vercel.app are taken by other accounts). VERIFIED on the live deployment: /api/markets returned 23 predictable markets from 800 scanned; /api/passport returned the owner's 5 on-chain predictions with tickers. NOT yet verified: sign-in and committing through the app (needs ORACLE_KEYPAIR_JSON on Vercel and the domain allowed in Privy)
- Dec 2 ~20:15 Lagos: Privy sign-in WORKS on https://fcpst.vercel.app (owner screenshot: passport page for Ah4n…vFHr, 0 calls). fcpst.vercel.app is the project's own domain (earlier note that it was taken was wrong). NOT yet verified: stamping a call through the app
- Dec 2: share card built: `web/app/api/card/route.tsx` (1200x630 PNG via next/og, node runtime, fonts in `web/assets/fonts`, numbers from `passportSummary` in lib/server.ts; no address = generic app card). `/passport/[address]` is now a server page with generateMetadata (og/twitter image) + client `AnyPassport`; share links carry `?c=<creature>` because the creature choice lives only on the device. PassportView: Save image link (`&dl=1`) and Share (file share where the browser allows, else link share, else copy). First tester feedback applied: hover "pop" (CSS `scale`/`translate`, hover-capable devices only) and eyes that follow the pointer page-wide (`components/useLook.ts`; Blip pupils, home-page eyes, leaderboard faces). Creature data moved to `components/creatures.ts` (shared by page and card). VERIFIED locally: tsc, next build, card renders for positive/negative/no-result passports against a stand-in RPC, og meta tags present, eye variables and hover scale change in headless Chromium. NOT VERIFIED: card on Vercel against devnet, phone share sheet, link preview inside X/WhatsApp
- Dec 2 20:35 Lagos: owner's FIRST stamp attempt through the app failed at the signing step with Privy's "request has expired / privy-request-expiry header" error (so /api/commit worked and the embedded wallet was asked to sign). Suspected cause, NOT confirmed: owner's device clock is wrong (Privy stamps each signing request with a deadline taken from the device clock). /api/commit now returns serverTime; the predict page shows a plain message with the measured clock offset when that error occurs. Owner enabled Vercel Web Analytics; `@vercel/analytics` added to the layout
- Dec 2 20:45 Lagos: FIRST CALL STAMPED THROUGH THE APP by the owner (email sign-in, embedded wallet Ah4n…vFHr, Al Hilal market 50% vs 80.5%; the earlier expiry error was his device clock). Embedded-wallet signing with the oracle co-signature is therefore VERIFIED end to end on devnet. Resolver run 46955765710 (manual) read 10 predictions across 9 markets
- Dec 2: CORRECTION: the resolver workflow's 15-minute schedule has NEVER fired (0 schedule-event runs; only 2 manual dispatches). Earlier "schedule now active" note was wrong. Cause unknown; workflow disabled/enabled to nudge it
- Dec 2: settlement moved into the app: `web/lib/settle.ts` + `POST /api/settle` ({address} = that user's waiting calls, no body = everyone's). Passport page calls it when a waiting call's market has ended; board calls it on open. Reads ticker from the on-chain registry, outcome from Kalshi (finalized yes/no only), sends [compute budget, resolve_market, score_prediction x up to 5] signed by the oracle, scores everyone waiting on that market, polls getSignatureStatuses. Rate limit 6/min/IP, 45s cooldown per scope, 3 min recheck per unfinished market, max 12 markets per run. VERIFIED locally against stand-in RPC and Kalshi servers: finalized yes/no -> correct instructions and outcome byte, valid oracle signature, 745-byte tx; active and scalar markets -> nothing sent. NOT VERIFIED: a real resolve + score on devnet (first markets due ~03:30-05:00 UTC Dec 3), compute use of 6 instructions in one tx
- Dec 2 21:00 Lagos: owner asked for more markets: predictable window widened from 72h to 120h (DEFAULT_WINDOW.maxCloseInMs, both copies). /api/markets now runs two scans in parallel (0-72h x8 pages, 72-120h x5 pages) and lists up to 36 quick-result markets first, then up to 18 later ones. Calls on later markets can resolve after the Dec 8 deadline
- Dec 2 21:05 Lagos: mag-build-standard audit #2: 60/100, not ready to submit. H1 no resolve/score proof on devnet; H2 held-price "free option" on commit; M1 oracle SOL drain; M2 leaderboard gaming (sybil, correlated markets, no n=10 calibration); M3 no web tests in repo; M4 Solana-fit story
- Dec 2 21:20 Lagos: branch `freshness` (NOT merged, NOT deployed): H2 fix: `commit_prediction` takes `attested_slot: u64`; program requires `attested_slot <= slot && slot - attested_slot <= 75` (MAX_ATTESTATION_AGE_SLOTS), new error 6010 StaleAttestation (0x177a). Client/CLI/web pass `getSlot("confirmed")` read right after the price. M1 fix: `/api/commit` verifies a Privy access token (ES256, jose, iss privy.io, aud app id) and caps calls per person (6/min, 60/day, in-memory) ONLY when env PRIVY_VERIFICATION_KEY (the app's public verification key from the Privy dashboard) is set; unset = check off. VERIFIED here: `cargo check -p passport`; tests compile (`cargo test --no-run --ignore-rust-version`); Rust/TS instruction bytes identical for all 4 instructions; web tsc + build; against stand-in servers the commit tx carries the slot, and missing/wrong-app/expired/forged tokens get 401 while a valid one passes. NOT VERIFIED: the 28 LiteSVM tests (owner must `anchor build` + `cargo test`), the upgrade on devnet, a real Privy token. ROLLOUT ORDER: owner upgrades program from this branch, then merge to main at once (old web + new program cannot stamp; new web + old program untested)
- Dec 2 21:25 Lagos: owner reports 28 LiteSVM tests passed on branch `freshness` (v0 build). Upgrade then REFUSED by devnet: "Detected sbpf_version required by the executable which are not enabled". His build is sBPF v0 (readelf Flags 0x0); devnet appears to enforce SIMD-0500 (v3-only deploys) now, though the 12:38 upgrade with the same toolchain went through. Program extended by 10240 bytes (harmless). Old program still live; main untouched; app unaffected. One buffer 7bVMQ5… holds 0.69 SOL (owner to close). To deploy any program change now: Agave CLI >= 4.3.0 and anchor-lang 1.2.0, build with `cargo build-sbf --arch v3`. Branch bumped to anchor-lang =1.2.0: `cargo check` passes, tests compile, Rust/TS bytes still identical. NOT VERIFIED: a v3 build, the tests on it, the upgrade
- Dec 3 08:40 Lagos: H1 CLOSED: in-app settlement worked on devnet overnight with no manual step (no GitHub runs since Dec 2 19:46 UTC). Live /api/passport for BRQN…tbc9: nScored 2, skill -734 bps (Toluca 2-1 = yes, Gremio 0-0 = no; MLS 1-1 market not final yet). Board: 9 passports, 29 calls, nobody ranked. Transaction signatures not captured (Hobby log retention is 1h)
- Dec 3: tester feedback round 2 (owner relayed): markets not grouped; nowhere explains scoring/tiers/skill-bar marker/what happens at 10/can tier drop; home too cramped, wants separate pages; mobile. BUILT on main: market sections (`groupOf` in web/lib/server.ts: series code first, rule wording second, catch-all "More markets") with filter chips; match name now found for "... of the A vs B professional ..." rules; new `/how` page (three steps, try-it calculator, Q&A on skill, bar, tiers, 10 calls, tier drops; tier numbers read live from new `/api/rules`); home reduced to hero + markets; nav gains "How it works"; on phones the tabs are a bar fixed to the bottom; phone layout pass across all pages; passport shows tier thresholds under the skill bar and a link to /how. VERIFIED locally against stand-in servers in headless Chromium at 375px and 1280px: no horizontal overflow on any page, screenshots reviewed. NOT VERIFIED: a real phone
- Dec 3 09:32 Lagos: PROGRAM UPGRADED on devnet with the freshness check (owner: Agave CLI updated, `cargo build-sbf --arch v3`, readelf Flags 0x3, 28 LiteSVM tests passed on that build, deploy sig 4bKM4A7x…PJ7vk). Owner merged `freshness` into main himself (my merge+push was refused by the session's safety check); production = 53b2435. Owner set PRIVY_VERIFICATION_KEY in Vercel (Production) and redeployed, so the sign-in check on /api/commit is ON. 09:53: owner stamped a call through the app under the new program and the sign-in check (tx 59BoWL7D…eqKY); board shows his passport at 4 calls. H2 and M1 from audit #2 are therefore live and exercised once. NOT TESTED on devnet: a deliberately stale attestation (covered by LiteSVM tests only), wallet (non-email) sign-in. To build the program from now on: Agave >= 4.3.0, `cargo build-sbf --manifest-path programs/passport/Cargo.toml --arch v3`
- Dec 1: combo (multivariate) markets excluded at the API (`mve_filter=exclude`) and in the adapter
- Dec 1: Kalshi responses over ~300KB get cut off on owner's connection; fetch pages of 50 over HTTP/1.1 with retries
- Dec 1: price benchmark is the mid of a two-sided quote; zero-bid, crossed or spread > 10% markets are excluded; last-trade price is never used

## Next Action
1. Eleazar pastes a real Kalshi sample (open markets closing within 48h + one settled market) to verify the adapter's field names; toolchain already reported (solana-cli 3.1.10, anchor-cli 1.1.2)
2. Apply go/no-go (≥10 usable markets closing within 48h; clear yes/no result; toolchain builds hello-world)
3. Align anchor-lang to his CLI version, `anchor keys sync`, adversarial program tests, deploy to devnet (needs his go-ahead)
4. Get GitHub repo name + push authorization
