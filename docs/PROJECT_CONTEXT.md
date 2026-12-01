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
- IMPLEMENTED, UNVERIFIED: `programs/passport` (cargo check passes on host with anchor-lang =1.1.2, matching his anchor-cli 1.1.2 and solana-cli 3.1.10; no SBF build)
- IMPLEMENTED: `scripts/spike-dflow.sh`, calibration example
- NOT IMPLEMENTED: program tests, app, oracle routes, share card, tier-gated trade, SDK, videos

## Verification
| Check | Result | Notes |
|---|---|---|
| `cargo test -p passport-math` | 14 passed | run Dec 1 |
| `cargo check -p passport` | passes | host only, not SBF |
| Calibration | SIMULATED | docs/calibration.txt; default min_scored raised 20→30 |
| anchor build / validator tests | NOT RUN | no anchor/solana in sandbox |
| DFlow live calls | NOT RUN | sandbox proxy blocks DFlow |

Integration status: DFlow UNVERIFIED; Solana deployment PLANNED.

## Decision Log
- Dec 1: prize pool corrected from $101k to $51k after live fetch of official page
- Dec 1: tier default min_scored 20→30 after Monte Carlo showed ~12–22% luck rate at n=20
- Dec 1: demo config may use a lower min_scored on devnet, labelled as demo

## Next Action
1. Eleazar runs `solana --version && anchor --version` and `bash scripts/spike-dflow.sh`, pastes output
2. Apply go/no-go (≥10 usable markets closing within 48h; clear yes/no result; toolchain builds hello-world)
3. Align anchor-lang to his CLI version, `anchor keys sync`, adversarial program tests, deploy to devnet (needs his go-ahead)
4. Get GitHub repo name + push authorization
