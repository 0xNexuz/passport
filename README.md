# Forecaster Passport

Predict real markets with $0, build a public track record that can't be edited, and unlock
real stakes only after you've shown skill against the market itself.

Built for the Solana Perps & Prediction Markets hackathon. Work started Dec 1 2026 in this repo.

## The idea

1. Pick a real prediction market (DFlow / Kalshi) and commit your probability. Free, no stake.
2. The server snapshots the market price and co-signs, so the price you're judged against is attested.
3. Your prediction is written on-chain and can't be changed.
4. When the market resolves, anyone can score it. Skill = how much better your Brier score is
   than the market price at commit time. Copying the market scores exactly zero.
5. Your Passport (tier + skill) gates how much real money the app lets you trade.

## Status (honest)

| Piece | Status |
|---|---|
| Scoring maths (`crates/passport-math`) | REAL — LOCAL: 14 unit tests pass (`cargo test -p passport-math`) |
| Tier thresholds | SIMULATED: Monte Carlo only, see `docs/calibration.txt`. Not real-market evidence |
| Anchor program (`programs/passport`) | REAL — DEVNET: deployed at `C9U6SQGK8AkDGPZv3miYz7GZj7Pi795hiBrbWSztXZ8W`; 22 simulator tests pass (happy path and attack cases). Devnet uses demo thresholds (10 resolved predictions) |
| Market data (`packages/markets`, Kalshi public API) | REAL — LOCAL: 38 tests, some on real captured samples; no live fetch code yet |
| App, oracle/relayer, share card | NOT IMPLEMENTED |
| Resolved-market evidence | NOT IMPLEMENTED (needs predictions on markets that close and resolve) |
| Real mainnet trade | NOT IMPLEMENTED; tier gate is app-level advisory in v1 |

## Known limits (designed in, disclosed)

- The oracle key is trusted for price, market-open attestation and outcome. Multisig is future work.
- Not sybil-resistant: one person can make many wallets.
- Luck at small n: simulation shows some no-skill forecasters reach a tier by chance. Tier 1 means
  "early signal", not proof. Default minimum is 30 resolved predictions.
- Tier cap on real trades is enforced in the app only, not by the program, in v1.
- Voided markets are never resolved or scored.
- Markets priced under 5% or over 95% are excluded; predictions outside 1–99% are rejected.
- Whoever calls `initialize_config` first becomes admin: call it right after deploy.

## Run what exists

```bash
cargo test -p passport-math                                   # scoring tests
cargo run --release -q -p passport-math --example calibrate   # tier simulation
anchor build && cargo test -p passport-tests                   # 18 program tests in LiteSVM (needs the built .so)
(cd packages/markets && pnpm install && pnpm test)             # market adapter tests
bash scripts/spike-dflow.sh                                   # read-only DFlow go/no-go check
```

## Open-source components

Anchor (`anchor-lang`) and its Solana crates. DFlow APIs for market data. Everything else is
original work written during the hackathon.

## License

MIT
