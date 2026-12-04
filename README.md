<p align="center"><img src="app-assets/favicon.svg" width="72" alt="Forecaster Passport logo"></p>

# Forecaster Passport

[![CI](https://github.com/0xNexuz/passport/actions/workflows/ci.yml/badge.svg)](https://github.com/0xNexuz/passport/actions/workflows/ci.yml)

**Prove you can call it before you bet a cent.**

Predict real prediction markets for free. Every call is written to Solana next to the market's
own price at that moment, and it can never be edited. When the market resolves, you are scored
against that price. Your passport shows whether you beat the market.

**Try it: [fcpst.vercel.app](https://fcpst.vercel.app)** · Solana devnet · no real money

**Watch the demo (2:30): [youtu.be/HS18qLc7tgs](https://youtu.be/HS18qLc7tgs)**

**Technical walkthrough (2:00): [youtu.be/dyMDspqaH4s](https://youtu.be/dyMDspqaH4s)**

<p align="center"><a href="https://youtu.be/HS18qLc7tgs"><img src="docs/img/demo.jpg" alt="Demo video: a call being stamped live with a Phantom wallet" width="860"></a></p>

<p align="center"><a href="https://fcpst.vercel.app"><img src="docs/img/home.jpg" alt="Forecaster Passport home page with open markets" width="860"></a></p>

Built for the [Solana Perps & Prediction Markets hackathon](https://hackathons.solana.com).
All work in this repository started on 1 December 2026.

> **Status on 4 December 2026:** the program and the web app are live on devnet. 13 passports have
> made 37 calls, and 14 calls across 6 passports have been scored on-chain with no manual step.
> Nobody has the 10 resolved calls needed for a tier yet. See [What is real today](#what-is-real-today).

## A look at the app

Every picture here is the real app showing live devnet and Kalshi data from 3 December 2026.

| Say your number | Your passport |
|---|---|
| <img src="docs/img/predict.jpg" alt="Prediction screen: you say 57%, the market says 56.5%"> | <img src="docs/img/passport.jpg" alt="A passport with five calls, three scored"> |
| Pick a market, drag to the chance you believe, and see what you gain or lose against the market's price before you stamp. | Each call sits next to the price it was made against. This one has 3 scored calls and the market is ahead, at −6.3%. |

| The board | How scoring works |
|---|---|
| <img src="docs/img/board.jpg" alt="The board, with nobody ranked yet"> | <img src="docs/img/how.jpg" alt="The How it works page"> |
| Ranked by skill against the market. Nobody appears until 10 of their calls have resolved. | A plain-language page with a calculator you can try. |

## What testers said

Six people outside the project tried it on 2 and 3 December and agreed to be named.

<p align="center"><a href="https://fcpst.vercel.app/testers.mp4"><img src="docs/img/testers.jpg" alt="Six testers and what they said" width="860"></a></p>

| Tester | In their words |
|---|---|
| Praise, [@Praise_prodigy](https://x.com/Praise_prodigy) | "you cooked bro" |
| Kelly, [@Kellycryptos](https://x.com/Kellycryptos) | "niceee" |
| Top Boy, [@TimiofNursing_](https://x.com/TimiofNursing_) | "straightforward" |
| Mate, [@wallstreetship](https://x.com/wallstreetship) | "this is really sick" |
| Big P, [@princesunk](https://x.com/princesunk) | "As a new user I understood most of this." |
| Mojeeb Titilayo, [@MojeebMotion](https://x.com/MojeebMotion) | Tested it on a tablet and sent a list of fixes |

What changed because of them: markets are grouped into sections, scoring has its own page, the
layout holds up on phones and tablets, and the creature's eyes follow the pointer. The 37-second
testers film is [here](https://fcpst.vercel.app/testers.mp4).

## Contents

- [A look at the app](#a-look-at-the-app)
- [What testers said](#what-testers-said)
- [The problem](#the-problem)
- [How it works](#how-it-works)
- [How scoring works](#how-scoring-works)
- [Live on devnet](#live-on-devnet)
- [What is real today](#what-is-real-today)
- [Security model](#security-model)
- [Known limits](#known-limits)
- [Run it yourself](#run-it-yourself)
- [Repository map](#repository-map)
- [Roadmap to submission](#roadmap-to-submission)
- [Open-source components](#open-source-components)

## The problem

Prediction markets ask newcomers to risk money before they know whether they are any good.
Most people are not better than the market, and they find out by losing.

There is also no portable way to show skill. A screenshot of one lucky win proves nothing, and
"number of correct calls" is easy to game by only picking near-certain events.

Forecaster Passport gives people a free, honest answer to one question: **are my calls better
than the market's price?**

## How it works

```mermaid
sequenceDiagram
    participant U as Forecaster
    participant O as Oracle (server key)
    participant K as Kalshi (market data)
    participant P as Passport program (Solana)

    U->>O: "I say 9% on this market"
    O->>K: read live price
    K-->>O: market says 12.5%
    O->>P: commit_prediction, signed by forecaster and oracle
    Note over P: call + market price stored together, permanently
    K-->>O: market finalized: NO
    O->>P: resolve_market (once, oracle only)
    U->>P: score_prediction (anyone can call)
    Note over P: passport updated: skill vs market, tier
```

1. **Call it.** Pick a real market and set your probability. It costs nothing.
2. **It gets stamped.** The oracle reads the market's live price and co-signs the transaction, so
   the price you are judged against is attested. The oracle also pays the network fee.
3. **It resolves.** When the market is final, the oracle records the outcome on-chain, once.
4. **You are scored.** Anyone can trigger scoring. Your passport accumulates your record.

## How scoring works

Each call is scored with the Brier score, the squared distance between a probability and what
happened (1 for yes, 0 for no). Lower is better. The program stores two running totals: yours
and the market's.

```
skill = 1 - (your total error / the market's total error)
```

| Skill | Meaning |
|---|---|
| Above 0 | Your calls were better than the market's prices |
| Exactly 0 | The same as the market. Copying the market always lands here |
| Below 0 | The market beat you |

**Worked example.** The market says 50% and you say 70%. The event happens.

- Your error: (0.7 - 1)² = 0.09
- Market error: (0.5 - 1)² = 0.25
- Skill on this call: 1 - 0.09 / 0.25 = **+64%**

Two rules stop easy gaming:

- Markets priced below 5% or above 95% cannot be predicted, so nobody farms near-certain events.
- Calls must be between 1% and 99%.

**Tiers** need a minimum number of resolved calls and a minimum skill. Production defaults are 30
resolved calls and +3% / +8% / +15% skill. Devnet currently runs **demo rules with a minimum of
10**, so a tier can be shown during the hackathon. At 10 calls, luck plays a large part.

## Live on devnet

| Item | Address |
|---|---|
| Program | [`C9U6SQGK8AkDGPZv3miYz7GZj7Pi795hiBrbWSztXZ8W`](https://explorer.solana.com/address/C9U6SQGK8AkDGPZv3miYz7GZj7Pi795hiBrbWSztXZ8W?cluster=devnet) |
| Config account | [`FCbgTDpzzTUG7dPE6LvqWqYSiwgs8hvdTuxGu6Ehszw2`](https://explorer.solana.com/address/FCbgTDpzzTUG7dPE6LvqWqYSiwgs8hvdTuxGu6Ehszw2?cluster=devnet) |
| Oracle | `6nxLujFCQDDAzUABa6MiXzJwdtQiiLe2UdmzK31sDaau` |
| Admin and upgrade authority | `BRQNysPJ4W1QaerVcqwmUeVUFWexAd9wK8jAd6Xxtbc9` |

**First predictions (2 December 2026).** Real Kalshi markets, real prices at the time of each
call. The full log is in [`data/commits.jsonl`](data/commits.jsonl).

| Market | Market price | Call | Transaction |
|---|---|---|---|
| St. Louis vs LAFC ends 1-1 | 12.5% | 9% | [2er7aF…nJC4](https://explorer.solana.com/tx/2er7aFGqtk5xZGc4S8mohZ3912sVsuHMcmFprdXRp68MWpDeTovhZbeMcHbgHVW17GzAekEYefyUAqEmLSU9nJC4?cluster=devnet) |
| Gremio vs Mirassol ends 0-0 | 7.5% | 4% | [3uH41B…4Pe5](https://explorer.solana.com/tx/3uH41BYdhL5bAh4DYZB4yXEZ1Z5LVHvNcHWcvu5ogtAuGgDheGoU99e3VQwwN7jkKpyuJwyeRtbMbr4vVCWt4Pe5?cluster=devnet) |
| Toluca beats Cruz Azul 2-1 | 9.5% | 6% | [45A279…eGxY](https://explorer.solana.com/tx/45A279GEgxKQQ3MMRCi3tK7hXc6VQaFhY585Ar6t2ZqsK8EV4BJm9bhGRdmLeMBrEVq5tCGVrHoqp4RumbyaeGxY?cluster=devnet) |
| Walmart card spend for November above 99 | 50.5% | 40% | [4uq2rp…renj](https://explorer.solana.com/tx/4uq2rpmxtrfvMkwwXQL9vnfKbRaga1MAmehniGMRHJAfBe5SiaDioHWifd3gTY3x77bxcEMqZncwTvAW4imSrenj?cluster=devnet) |
| Fast food card spend index above 96 | 27% | 20% | [2d8LfJ…rwis](https://explorer.solana.com/tx/2d8LfJeJS4PCVrJGD7aZWVnELHnUYEiySN7bJ4ReNsYRTb2aEVwAi2V6MD3yXjEpcwgLGm3fbmho1tvkDHRvrwis?cluster=devnet) |

## What is real today

| Piece | Status | Evidence |
|---|---|---|
| Scoring maths (`crates/passport-math`) | Real, tested locally | 14 unit tests, including a check against a floating-point reference |
| Solana program (`programs/passport`) | Real, on devnet | 28 tests run the compiled program in a local Solana simulator and pass on the sBPF v3 build that is deployed. Upgraded 3 Dec with the price-freshness check: [upgrade](https://explorer.solana.com/tx/4bKM4A7x9eswQB3yAnAA7EGrC8QScez1vFLJzKELrSaSU46XUXDeq6YTcbSLKVPp4y2SKtYPM5tNCwWQM5yPJ7vk?cluster=devnet), [first call under the new rule](https://explorer.solana.com/tx/59BoWL7D8H6dyrpBTZ7FoXdv6YiGYpSJoA8PxnfimhA4CnS2xtQHWXQt377zD2KzBqvvR1apNFjsYRBaexCceqKY?cluster=devnet) |
| Market data adapter (`packages/markets`) | Real, tested locally | 38 tests, some on responses captured from the live Kalshi API |
| Operator CLI (`scripts/cli.ts`) | Real, used on devnet | Listed live markets and committed the five predictions above |
| Client encoding (`scripts/lib.ts`) | Real, cross-checked | Instruction bytes and account lists match the Rust client exactly |
| Tier thresholds | Simulated | Monte Carlo only, not real-market evidence. At the production setting (30 resolved calls) see [`docs/calibration.txt`](docs/calibration.txt). At the devnet demo setting (10 calls) see [`docs/calibration-demo.txt`](docs/calibration-demo.txt): a forecaster with no information who adds noise to the market's price still reaches some tier about 30% of the time, against about 56% for one with real information. **A tier after 10 calls is weak evidence**, and the app labels the board "early results" for that reason |
| Resolve and score on devnet | Real, on devnet | Three markets resolved and scored on 3 Dec; passport `BRQN…tbc9` shows them |
| Automatic resolving (app, `web/lib/settle.ts`) | Real, on devnet | Opening a passport or the board checks finished markets on Kalshi and records finalized results and scores with the oracle key. First real results recorded overnight on 3 Dec: passport `BRQN…tbc9` shows 3 calls scored (skill −6.3%) with no manual step |
| Backup resolver (`.github/workflows/resolver.yml`) | Works when started by hand | The same job as a GitHub workflow. Two manual runs succeeded; its 15-minute schedule has not fired once, so it is not relied on |
| Web app (`web/`): markets, how it works, predict, passport, leaderboard | Live at [fcpst.vercel.app](https://fcpst.vercel.app) | Used by real testers: 13 passports and 37 calls on 4 Dec. 22 tests run the built app against stand-in Solana and Kalshi services on every push (`web/tests`): what it offers, what it signs, what it refuses to broadcast, when it records a result, the sign-in check and the share card |
| Sign-in with email or wallet (Privy) | Real, both exercised | Calls have been stamped through email sign-in and through Phantom ([Phantom call](https://explorer.solana.com/tx/RvXEC9UkNFqtnEMsyMoh5fU6GVjacio8jSDrf83b8igxcCdtonFz75cFRB83YCC3b25QZxyNznSNw8CMU5EASA1?cluster=devnet), wallet in Testnet Mode). The server checks the sign-in before handing out a call to sign. Solflare was tried on 3 Dec and connected, signed in and stamped (reported by the owner; no transaction link recorded here yet). A Phantom wallet left on mainnet was tried on 4 Dec: the app asks you to switch to Testnet Mode (devnet), then works (reported by the owner) |
| Share card image | Built | `/api/card` draws a passport picture from on-chain numbers; used for link previews, Save image and Share. Checked locally against stand-in data, not yet with a real phone share sheet |
| Real-money trading step | Not built | Not part of the current scope |

## Security model

**What the program enforces on-chain**

- A prediction needs two signatures: the forecaster's and the oracle's.
- One prediction per wallet per market. It cannot be edited or repeated.
- No prediction can be made on a market that already has a recorded result.
- The oracle's price attestation carries the slot it was read at, and a prediction must land within
  75 slots (about 30 seconds) of it. A signed price cannot be held back until the market has moved.
- Only the oracle can record a result, only once, and only as yes or no.
- A prediction is scored exactly once, against its own market's result, into its own passport.
- Only the admin can change the oracle key or the tier rules.
- Each market's ticker is registered on-chain, and the program checks it against the market hash,
  so a prediction's market can always be looked up and a wrong mapping cannot be stored.

**Attacks covered by tests** (`crates/passport-tests`, 28 tests against the compiled program)

| Attack | Result |
|---|---|
| A fake oracle, or the user acting as their own oracle | Rejected |
| Committing on someone's behalf without their signature | Rejected |
| Changing or repeating a prediction | Rejected |
| Sending a price attestation that is too old, or dated in the future | Rejected |
| Predicting an already-resolved market, including by swapping in another market's empty result account | Rejected |
| A non-oracle recording a result, or flipping a recorded result | Rejected |
| Scoring before resolution, or scoring twice | Rejected |
| Scoring against another market's result, or crediting someone else's passport | Rejected |
| Initializing the config twice, or with invalid tier rules | Rejected |
| A non-admin, including the oracle, updating the config | Rejected |

**What the market adapter refuses.** It fails closed: a market with a missing or odd field is
excluded, never guessed. A market can be predicted only if it is open, ends between 1 and 120
hours from now, has not started, has a two-sided quote priced 5% to 95% with a spread of 10% or
less, and has traded volume of at least 1,000. Results are recorded only once Kalshi marks the
market `finalized`.

## Known limits

These are designed in and stated openly.

- **The oracle is trusted.** One server key attests the price, that the market was open, and the
  outcome. A wrong recorded outcome cannot be corrected. A multisig or a dispute window is future
  work.
- **The app's rate limit is best-effort.** The server only signs transactions it built itself, and it
  stops when the oracle's fee balance runs low, but a determined person could still use up the
  devnet fee budget.
- **Not sybil-resistant.** One person can open several passports and show only the best one.
- **Calls are public.** Anyone can copy a forecaster's call before the market closes.
- **Luck at small samples.** In simulation, some no-skill forecasters reach a tier by chance. A
  tier at 10 calls is an early signal, not proof.
- **Thin markets.** The volume floor reduces weak price benchmarks but does not remove them. The
  unit of Kalshi's volume field has not been confirmed.
- **Voided or scalar markets** are never resolved or scored.

## Run it yourself

Requirements: Rust, Solana CLI 3.1, Anchor CLI 1.1.2, Node 22 or newer, pnpm, curl.

```bash
# Scoring maths
cargo test -p passport-math

# Program tests (build first: they load the compiled program)
cargo build-sbf --manifest-path programs/passport/Cargo.toml --arch v3 && cargo test -p passport-tests

# Web app tests (they run the built app against stand-in services; no network needed)
cd web && npm ci && npm run build && npm test && cd ..

# Market adapter
cd packages/markets && pnpm install && pnpm test && cd ../..

# Tier threshold simulation
cargo run --release -q -p passport-math --example calibrate
```

Read live state from devnet. No keys are needed for these two:

```bash
cd scripts && npm ci
npx tsx cli.ts list --limit 10                      # predictable markets right now
npx tsx cli.ts show --address BRQNysPJ4W1QaerVcqwmUeVUFWexAd9wK8jAd6Xxtbc9
```

`commit` and `resolve` need the oracle key, which is not in this repository.

## Repository map

```
programs/passport/      Solana program (Anchor): commit, resolve, score, config
crates/passport-math/   Pure scoring maths shared by the program and tests
crates/passport-tests/  Program tests in a local Solana simulator (LiteSVM)
packages/markets/       Kalshi adapter: normalize, filter, map outcomes, hash tickers
scripts/                Operator CLI, hand-encoded client, config init script
web/                    Next.js app: pages, server routes for the oracle, Privy sign-in
data/commits.jsonl      Public log of every prediction committed so far
docs/                   Project context, decision log, calibration output
app-assets/             Logo and favicon
```

## Roadmap to submission

Submissions close 8 December 2026, 22:00 Lagos time.

| Priority | Item |
|---|---|
| Done | First markets resolved and scored on devnet |
| Done | Full flow through the web app with real testers |
| Done | Share card for a passport |
| P0 | At least one passport with 10 resolved calls |
| Done | Demo video |
| Done | Technical walkthrough |
| Done | Tried a wallet left on mainnet: the app asks you to switch to Testnet Mode (devnet) |
| P2 | `getTier(wallet)` helper for other apps |

## Open-source components

- [Anchor](https://github.com/solana-foundation/anchor) and the Solana crates it depends on
- [LiteSVM](https://github.com/LiteSVM/litesvm) for program tests
- [`@solana/web3.js`](https://github.com/solana-foundation/solana-web3.js), TypeScript, tsx, Vitest
- [Next.js](https://nextjs.org), React, and [Privy](https://privy.io) for sign-in and embedded wallets
- [Helius](https://www.helius.dev) RPC (devnet, the plan offered to hackathon participants) for all server-side Solana traffic: reading passports and the board, stamping calls and settling markets. It is set through the `RPC_URL` environment variable; without it the app falls back to the public devnet endpoint. No other Helius product is used
- Market data from Kalshi's public API

Everything else in this repository is original work written during the hackathon.

## License

[MIT](LICENSE)
