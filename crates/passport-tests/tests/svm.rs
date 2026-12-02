//! Validator-level tests: the real compiled program runs inside LiteSVM.
//!
//! Requires `anchor build` first (loads target/deploy/passport.so).
//! Run: `anchor build && cargo test -p passport-tests`

use anchor_lang::{
    prelude::{Clock, Pubkey}, solana_program::instruction::Instruction, system_program, AccountDeserialize,
    InstructionData, ToAccountMetas,
};
use litesvm::{types::FailedTransactionMetadata, LiteSVM};
use solana_keypair::Keypair;
use solana_message::Message;
use solana_signer::Signer;
use solana_transaction::Transaction;

const SOL: u64 = 1_000_000_000;
const YES: u8 = 1;
const NO: u8 = 2;

// Anchor custom error codes: 6000 + position in PassportError.
const E_INVALID_THRESHOLDS: u32 = 6000;
const E_PROB_RANGE: u32 = 6001;
const E_PRICE_RANGE: u32 = 6002;
const E_ALREADY_RESOLVED: u32 = 6003;
const E_INVALID_OUTCOME: u32 = 6004;
const E_ALREADY_SCORED: u32 = 6005;
const E_NOT_ORACLE: u32 = 6006;
const E_NOT_ADMIN: u32 = 6008;
const E_INVALID_TICKER: u32 = 6009;
const E_STALE_ATTESTATION: u32 = 6010;
// Anchor framework errors.
const E_CONSTRAINT_SEEDS: u32 = 2006;
const E_ACCOUNT_NOT_INITIALIZED: u32 = 3012;

type TxResult = Result<(), FailedTransactionMetadata>;

struct Env {
    svm: LiteSVM,
    admin: Keypair,
    oracle: Keypair,
}

fn pda(seeds: &[&[u8]]) -> Pubkey {
    Pubkey::find_program_address(seeds, &passport::ID).0
}
fn config_pda() -> Pubkey {
    pda(&[b"config"])
}
fn market_pda(h: &[u8; 32]) -> Pubkey {
    pda(&[b"market", h])
}
fn pred_pda(user: &Pubkey, h: &[u8; 32]) -> Pubkey {
    pda(&[b"pred", user.as_ref(), h])
}
fn passport_pda(user: &Pubkey) -> Pubkey {
    pda(&[b"passport", user.as_ref()])
}
fn hash(n: u8) -> [u8; 32] {
    [n; 32]
}

fn new_svm() -> LiteSVM {
    let so = concat!(env!("CARGO_MANIFEST_DIR"), "/../../target/deploy/passport.so");
    assert!(
        std::path::Path::new(so).exists(),
        "target/deploy/passport.so not found: run `anchor build` first"
    );
    let mut svm = LiteSVM::new();
    svm.add_program_from_file(passport::ID, so).expect("load passport.so");
    svm
}

fn funded(svm: &mut LiteSVM) -> Keypair {
    let k = Keypair::new();
    svm.airdrop(&k.pubkey(), 10 * SOL).expect("airdrop");
    k
}

fn send(svm: &mut LiteSVM, ix: Instruction, payer: &Keypair, signers: &[&Keypair]) -> TxResult {
    // A fresh blockhash each time so a repeated instruction is a new transaction.
    svm.expire_blockhash();
    let msg = Message::new(&[ix], Some(&payer.pubkey()));
    let tx = Transaction::new(signers, msg, svm.latest_blockhash());
    svm.send_transaction(tx).map(|_| ())
}

#[track_caller]
fn assert_custom(res: TxResult, code: u32) {
    let err = res.expect_err("transaction should have failed");
    let dbg = format!("{:?}", err.err);
    assert!(
        dbg.contains(&format!("Custom({code})")),
        "expected Custom({code}), got {dbg}\nlogs: {:#?}",
        err.meta.logs
    );
}

fn init_config_ix(admin: &Pubkey, oracle: Pubkey, min: u32, t1: i32, t2: i32, t3: i32) -> Instruction {
    Instruction {
        program_id: passport::ID,
        accounts: passport::accounts::InitializeConfig {
            config: config_pda(),
            admin: *admin,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
        data: passport::instruction::InitializeConfig {
            oracle,
            min_scored: min,
            tier1_bps: t1,
            tier2_bps: t2,
            tier3_bps: t3,
        }
        .data(),
    }
}

fn update_config_ix(admin: &Pubkey, oracle: Pubkey, min: u32, t1: i32, t2: i32, t3: i32) -> Instruction {
    Instruction {
        program_id: passport::ID,
        accounts: passport::accounts::UpdateConfig { config: config_pda(), admin: *admin }.to_account_metas(None),
        data: passport::instruction::UpdateConfig {
            oracle,
            min_scored: min,
            tier1_bps: t1,
            tier2_bps: t2,
            tier3_bps: t3,
        }
        .data(),
    }
}

fn ticker_hash(ticker: &str) -> [u8; 32] {
    solana_sha256_hasher::hashv(&[b"kalshi:", ticker.as_bytes()]).to_bytes()
}
fn ticker_pda(h: &[u8; 32]) -> Pubkey {
    pda(&[b"ticker", h])
}
fn register_ix(payer: &Pubkey, h: [u8; 32], ticker: &str) -> Instruction {
    Instruction {
        program_id: passport::ID,
        accounts: passport::accounts::RegisterMarket {
            payer: *payer,
            market_info: ticker_pda(&h),
            system_program: system_program::ID,
        }
        .to_account_metas(None),
        data: passport::instruction::RegisterMarket { market_hash: h, ticker: ticker.to_string() }.data(),
    }
}

fn commit_ix(user: &Pubkey, oracle: &Pubkey, h: [u8; 32], prob: u16, price: u16, attested_slot: u64) -> Instruction {
    Instruction {
        program_id: passport::ID,
        accounts: passport::accounts::CommitPrediction {
            config: config_pda(),
            user: *user,
            oracle: *oracle,
            prediction: pred_pda(user, &h),
            passport: passport_pda(user),
            market_result: market_pda(&h),
            system_program: system_program::ID,
        }
        .to_account_metas(None),
        data: passport::instruction::CommitPrediction {
            market_hash: h,
            prob_bps: prob,
            market_price_bps: price,
            attested_slot,
        }
        .data(),
    }
}

fn resolve_ix(oracle: &Pubkey, h: [u8; 32], outcome: u8) -> Instruction {
    Instruction {
        program_id: passport::ID,
        accounts: passport::accounts::ResolveMarket {
            config: config_pda(),
            oracle: *oracle,
            market_result: market_pda(&h),
            system_program: system_program::ID,
        }
        .to_account_metas(None),
        data: passport::instruction::ResolveMarket { market_hash: h, outcome }.data(),
    }
}

fn score_ix_with(prediction: Pubkey, market_result: Pubkey, passport_acc: Pubkey) -> Instruction {
    Instruction {
        program_id: passport::ID,
        accounts: passport::accounts::ScorePrediction {
            config: config_pda(),
            prediction,
            market_result,
            passport: passport_acc,
        }
        .to_account_metas(None),
        data: passport::instruction::ScorePrediction {}.data(),
    }
}
fn score_ix(user: &Pubkey, h: [u8; 32]) -> Instruction {
    score_ix_with(pred_pda(user, &h), market_pda(&h), passport_pda(user))
}

impl Env {
    /// Program loaded and config initialized with the given tier rules.
    fn with_thresholds(min: u32, t1: i32, t2: i32, t3: i32) -> Self {
        let mut svm = new_svm();
        let admin = funded(&mut svm);
        let oracle = funded(&mut svm);
        let ix = init_config_ix(&admin.pubkey(), oracle.pubkey(), min, t1, t2, t3);
        send(&mut svm, ix, &admin, &[&admin]).expect("initialize_config");
        Env { svm, admin, oracle }
    }
    fn new() -> Self {
        Self::with_thresholds(30, 300, 800, 1_500)
    }
    fn user(&mut self) -> Keypair {
        funded(&mut self.svm)
    }
    /// The cluster's current slot, as the oracle would read it when attesting a price.
    fn slot(&self) -> u64 {
        self.svm.get_sysvar::<Clock>().slot
    }
    fn commit(&mut self, user: &Keypair, h: [u8; 32], prob: u16, price: u16) -> TxResult {
        let slot = self.slot();
        self.commit_attested_at(user, h, prob, price, slot)
    }
    /// A commit whose price attestation carries the given slot, sent now.
    fn commit_attested_at(&mut self, user: &Keypair, h: [u8; 32], prob: u16, price: u16, attested_slot: u64) -> TxResult {
        let ix = commit_ix(&user.pubkey(), &self.oracle.pubkey(), h, prob, price, attested_slot);
        send(&mut self.svm, ix, &self.oracle, &[&self.oracle, user])
    }
    fn resolve(&mut self, h: [u8; 32], outcome: u8) -> TxResult {
        let ix = resolve_ix(&self.oracle.pubkey(), h, outcome);
        send(&mut self.svm, ix, &self.oracle, &[&self.oracle])
    }
    fn score(&mut self, user: &Pubkey, h: [u8; 32], payer: &Keypair) -> TxResult {
        send(&mut self.svm, score_ix(user, h), payer, &[payer])
    }
    fn passport(&self, user: &Pubkey) -> passport::Passport {
        let acc = self.svm.get_account(&passport_pda(user)).expect("passport account");
        passport::Passport::try_deserialize(&mut &acc.data[..]).expect("decode passport")
    }
    fn prediction(&self, user: &Pubkey, h: &[u8; 32]) -> passport::Prediction {
        let acc = self.svm.get_account(&pred_pda(user, h)).expect("prediction account");
        passport::Prediction::try_deserialize(&mut &acc.data[..]).expect("decode prediction")
    }
}

// ------------------------------------------------------------------ happy path

#[test]
fn full_flow_commit_resolve_score() {
    let mut env = Env::new();
    let user = env.user();
    let stranger = env.user();
    let h = hash(1);

    env.commit(&user, h, 7_000, 5_000).expect("commit");
    let pred = env.prediction(&user.pubkey(), &h);
    assert_eq!(pred.user, user.pubkey());
    assert_eq!(pred.market_hash, h);
    assert_eq!((pred.prob_bps, pred.market_price_bps, pred.scored), (7_000, 5_000, false));

    env.resolve(h, YES).expect("resolve");
    // Anyone may score: a stranger pays and signs.
    env.score(&user.pubkey(), h, &stranger).expect("score");

    let p = env.passport(&user.pubkey());
    assert_eq!(p.user, user.pubkey());
    assert_eq!(p.n_scored, 1);
    assert_eq!(p.sum_user_brier, 9_000_000); // (7000-10000)^2
    assert_eq!(p.sum_market_brier, 25_000_000); // (5000-10000)^2
    assert_eq!(p.skill_bps, 6_400);
    assert_eq!(p.tier, 0, "below min_scored, so no tier yet");
    assert!(env.prediction(&user.pubkey(), &h).scored);
}

#[test]
fn passport_accumulates_across_markets_and_matches_math_crate() {
    let mut env = Env::with_thresholds(2, 300, 800, 1_500);
    let user = env.user();
    let cases = [(1u8, 7_000u16, 5_000u16, YES), (2, 2_000, 4_000, NO), (3, 6_000, 8_000, YES)];
    let (mut su, mut sm) = (0u64, 0u64);
    for (i, (n, prob, price, outcome)) in cases.into_iter().enumerate() {
        let h = hash(n);
        env.commit(&user, h, prob, price).expect("commit");
        env.resolve(h, outcome).expect("resolve");
        env.score(&user.pubkey(), h, &user).expect("score");
        let (u, m) = passport_math::scores(prob, price, outcome).unwrap();
        (su, sm) = passport_math::add_scores(su, sm, u, m).unwrap();
        let p = env.passport(&user.pubkey());
        assert_eq!(p.n_scored as usize, i + 1);
        assert_eq!((p.sum_user_brier, p.sum_market_brier), (su, sm));
        assert_eq!(p.skill_bps, passport_math::skill_bps(su, sm).unwrap());
    }
    let p = env.passport(&user.pubkey());
    let th = passport_math::TierThresholds { min_scored: 2, tier1_bps: 300, tier2_bps: 800, tier3_bps: 1_500 };
    assert_eq!(p.tier, passport_math::tier(3, p.skill_bps, &th));
    assert!(p.tier >= 1, "this history beats the market, so a tier is expected");
}

#[test]
fn copying_the_market_scores_zero_skill_and_no_tier() {
    let mut env = Env::with_thresholds(1, 300, 800, 1_500);
    let user = env.user();
    let h = hash(1);
    env.commit(&user, h, 6_200, 6_200).expect("commit");
    env.resolve(h, NO).expect("resolve");
    env.score(&user.pubkey(), h, &user).expect("score");
    let p = env.passport(&user.pubkey());
    assert_eq!((p.skill_bps, p.tier), (0, 0));
}

#[test]
fn two_users_have_separate_passports() {
    let mut env = Env::new();
    let (a, b) = (env.user(), env.user());
    let h = hash(1);
    env.commit(&a, h, 9_000, 5_000).expect("commit a");
    env.commit(&b, h, 1_000, 5_000).expect("commit b");
    env.resolve(h, YES).expect("resolve");
    env.score(&a.pubkey(), h, &a).expect("score a");
    env.score(&b.pubkey(), h, &a).expect("score b");
    assert!(env.passport(&a.pubkey()).skill_bps > 0);
    assert!(env.passport(&b.pubkey()).skill_bps < 0);
}

// ------------------------------------------------------------------ config

#[test]
fn config_cannot_be_initialized_twice() {
    let mut env = Env::new();
    let attacker = env.user();
    let ix = init_config_ix(&attacker.pubkey(), attacker.pubkey(), 1, 1, 2, 3);
    assert!(send(&mut env.svm, ix, &attacker, &[&attacker]).is_err());
    // And the original admin cannot overwrite it either.
    let admin_pk = env.admin.pubkey();
    let ix = init_config_ix(&admin_pk, admin_pk, 1, 1, 2, 3);
    let admin = env.admin.insecure_clone();
    assert!(send(&mut env.svm, ix, &admin, &[&admin]).is_err());
}

#[test]
fn config_rejects_invalid_thresholds() {
    for (min, t1, t2, t3) in [(0, 300, 800, 1_500), (30, 0, 800, 1_500), (30, -1, 800, 1_500), (30, 900, 800, 1_500), (30, 300, 800, 700), (30, 300, 800, 10_001)] {
        let mut svm = new_svm();
        let admin = funded(&mut svm);
        let ix = init_config_ix(&admin.pubkey(), admin.pubkey(), min, t1, t2, t3);
        assert_custom(send(&mut svm, ix, &admin, &[&admin]), E_INVALID_THRESHOLDS);
    }
}

#[test]
fn only_the_admin_can_update_config() {
    let mut env = Env::new();
    let attacker = env.user();
    let ix = update_config_ix(&attacker.pubkey(), attacker.pubkey(), 1, 1, 2, 3);
    assert_custom(send(&mut env.svm, ix, &attacker, &[&attacker]), E_NOT_ADMIN);
    // The oracle is not the admin either.
    let oracle = env.oracle.insecure_clone();
    let ix = update_config_ix(&oracle.pubkey(), oracle.pubkey(), 1, 1, 2, 3);
    assert_custom(send(&mut env.svm, ix, &oracle, &[&oracle]), E_NOT_ADMIN);
    // The real admin with invalid thresholds is rejected too.
    let admin = env.admin.insecure_clone();
    let ix = update_config_ix(&admin.pubkey(), oracle.pubkey(), 30, 0, 800, 1_500);
    assert_custom(send(&mut env.svm, ix, &admin, &[&admin]), E_INVALID_THRESHOLDS);
}

#[test]
fn admin_can_rotate_the_oracle_and_the_old_key_stops_working() {
    let mut env = Env::new();
    let user = env.user();
    let new_oracle = env.user();
    let admin = env.admin.insecure_clone();
    let old_oracle = env.oracle.insecure_clone();
    let ix = update_config_ix(&admin.pubkey(), new_oracle.pubkey(), 30, 300, 800, 1_500);
    send(&mut env.svm, ix, &admin, &[&admin]).expect("update_config");

    // Old oracle is now rejected for both commit and resolve.
    assert_custom(env.commit(&user, hash(1), 7_000, 5_000), E_NOT_ORACLE);
    assert_custom(env.resolve(hash(1), YES), E_NOT_ORACLE);
    assert_eq!(old_oracle.pubkey(), env.oracle.pubkey());

    // New oracle works.
    env.oracle = new_oracle;
    env.commit(&user, hash(1), 7_000, 5_000).expect("commit with new oracle");
    env.resolve(hash(1), YES).expect("resolve with new oracle");
}

#[test]
fn updated_tier_rules_apply_from_the_next_score() {
    let mut env = Env::new(); // min_scored 30
    let user = env.user();
    let admin = env.admin.insecure_clone();
    env.commit(&user, hash(1), 9_000, 5_000).expect("commit 1");
    env.commit(&user, hash(2), 9_000, 5_000).expect("commit 2");
    env.resolve(hash(1), YES).expect("resolve 1");
    env.resolve(hash(2), YES).expect("resolve 2");
    env.score(&user.pubkey(), hash(1), &user).expect("score 1");
    assert_eq!(env.passport(&user.pubkey()).tier, 0);

    let ix = update_config_ix(&admin.pubkey(), env.oracle.pubkey(), 2, 300, 800, 1_500);
    send(&mut env.svm, ix, &admin, &[&admin]).expect("update_config");
    assert_eq!(env.passport(&user.pubkey()).tier, 0, "not recomputed retroactively");
    env.score(&user.pubkey(), hash(2), &user).expect("score 2");
    assert_eq!(env.passport(&user.pubkey()).tier, 3);
}

/// Prints the exact instruction bytes so scripts/init-config.mjs can be checked against them.
#[test]
fn print_initialize_config_bytes() {
    let ix = init_config_ix(&Pubkey::new_from_array([7; 32]), Pubkey::new_from_array([9; 32]), 10, 300, 800, 1_500);
    let hex: String = ix.data.iter().map(|b| format!("{b:02x}")).collect();
    println!("INITDATA {hex}");
    println!("CONFIGPDA {}", config_pda());
    assert_eq!(ix.accounts.len(), 3);
    assert_eq!(ix.accounts[0].pubkey, config_pda());
}

/// Prints instruction bytes and account lists so scripts/lib.ts can be checked against them.
#[test]
fn print_instruction_encodings() {
    let (user, oracle, h) = (Pubkey::new_from_array([7; 32]), Pubkey::new_from_array([9; 32]), [3u8; 32]);
    let dump = |name: &str, ix: Instruction| {
        let hex: String = ix.data.iter().map(|b| format!("{b:02x}")).collect();
        let metas: Vec<String> = ix
            .accounts
            .iter()
            .map(|m| format!("{}:{}{}", m.pubkey, if m.is_signer { "s" } else { "-" }, if m.is_writable { "w" } else { "-" }))
            .collect();
        println!("IX {name} {hex} {}", metas.join(","));
    };
    dump("commit", commit_ix(&user, &oracle, h, 6_300, 4_200, 123_456_789));
    dump("resolve", resolve_ix(&oracle, h, 2));
    dump("score", score_ix(&user, h));
    let t = "KXWMTCC-26DEC05-T99";
    dump("register", register_ix(&oracle, ticker_hash(t), t));
}

// ------------------------------------------------------------------ market registry

#[test]
fn anyone_can_register_a_market_and_it_is_repeatable() {
    let mut env = Env::new();
    let stranger = env.user();
    let ticker = "KXMLSSCORE-26DEC02STLLAFC-STL1LAFC1";
    let h = ticker_hash(ticker);
    // Known value: the same hash the TypeScript client produced for the first live prediction.
    let hex: String = h.iter().map(|b| format!("{b:02x}")).collect();
    assert_eq!(hex, "9827ff6dd9facb12ea2a117fb0af4b7399a748e3d85be22f6d97c87d153731a6");

    send(&mut env.svm, register_ix(&stranger.pubkey(), h, ticker), &stranger, &[&stranger]).expect("register");
    send(&mut env.svm, register_ix(&stranger.pubkey(), h, ticker), &stranger, &[&stranger]).expect("register again");
    let acc = env.svm.get_account(&ticker_pda(&h)).expect("market info");
    let info = passport::MarketInfo::try_deserialize(&mut &acc.data[..]).expect("decode");
    assert_eq!(info.ticker, ticker);
    assert_eq!(info.market_hash, h);
}

#[test]
fn a_wrong_or_malformed_ticker_cannot_be_registered() {
    let mut env = Env::new();
    let user = env.user();
    let h = ticker_hash("REAL-TICKER");
    // A different ticker for the same hash.
    assert_custom(send(&mut env.svm, register_ix(&user.pubkey(), h, "FAKE-TICKER"), &user, &[&user]), E_INVALID_TICKER);
    // Empty and over-long tickers, even with a matching hash.
    assert_custom(send(&mut env.svm, register_ix(&user.pubkey(), ticker_hash(""), ""), &user, &[&user]), E_INVALID_TICKER);
    let long = "X".repeat(65);
    assert_custom(send(&mut env.svm, register_ix(&user.pubkey(), ticker_hash(&long), &long), &user, &[&user]), E_INVALID_TICKER);
    // The longest allowed ticker works.
    let max = "X".repeat(64);
    send(&mut env.svm, register_ix(&user.pubkey(), ticker_hash(&max), &max), &user, &[&user]).expect("64 chars");
    // A registered mapping cannot be overwritten with another ticker.
    send(&mut env.svm, register_ix(&user.pubkey(), h, "REAL-TICKER"), &user, &[&user]).expect("register real");
    assert_custom(send(&mut env.svm, register_ix(&user.pubkey(), h, "OTHER"), &user, &[&user]), E_INVALID_TICKER);
}

#[test]
fn register_and_commit_fit_in_one_transaction() {
    let mut env = Env::new();
    let user = env.user();
    let ticker = "KXWMTCC-26DEC05-T99";
    let h = ticker_hash(ticker);
    let oracle = env.oracle.insecure_clone();
    env.svm.expire_blockhash();
    let ixs = [register_ix(&oracle.pubkey(), h, ticker), commit_ix(&user.pubkey(), &oracle.pubkey(), h, 4_000, 5_050, env.slot())];
    let msg = Message::new(&ixs, Some(&oracle.pubkey()));
    let tx = Transaction::new(&[&oracle, &user], msg, env.svm.latest_blockhash());
    env.svm.send_transaction(tx).expect("register + commit");
    assert_eq!(env.prediction(&user.pubkey(), &h).prob_bps, 4_000);
    assert!(env.svm.get_account(&ticker_pda(&h)).is_some());
}

// ------------------------------------------------------------------ commit attacks

#[test]
fn commit_requires_the_real_oracle() {
    let mut env = Env::new();
    let user = env.user();
    let fake = env.user();
    // A self-appointed "oracle" signs and pays: must be rejected.
    let ix = commit_ix(&user.pubkey(), &fake.pubkey(), hash(1), 7_000, 5_000, env.slot());
    assert_custom(send(&mut env.svm, ix, &fake, &[&fake, &user]), E_NOT_ORACLE);
    // The user acting as their own oracle: must be rejected.
    let ix = commit_ix(&user.pubkey(), &user.pubkey(), hash(1), 7_000, 5_000, env.slot());
    assert_custom(send(&mut env.svm, ix, &user, &[&user]), E_NOT_ORACLE);
}

#[test]
fn commit_requires_the_users_signature() {
    let mut env = Env::new();
    let victim = env.user();
    // The oracle alone tries to commit on a user's behalf: the user is marked as a signer,
    // so the transaction cannot even be signed without their key.
    let mut ix = commit_ix(&victim.pubkey(), &env.oracle.pubkey(), hash(1), 7_000, 5_000, env.slot());
    for meta in ix.accounts.iter_mut() {
        if meta.pubkey == victim.pubkey() {
            meta.is_signer = false;
        }
    }
    let oracle = env.oracle.insecure_clone();
    assert!(send(&mut env.svm, ix, &oracle, &[&oracle]).is_err());
    assert!(env.svm.get_account(&pred_pda(&victim.pubkey(), &hash(1))).is_none());
}

/// The "pick the better price" attack: hold a signed price, wait for the market to move, then send it.
#[test]
fn commit_rejects_a_stale_price_attestation() {
    let mut env = Env::new();
    let user = env.user();
    let attested = env.slot();
    let max = passport::MAX_ATTESTATION_AGE_SLOTS;

    // One slot past the limit: refused, and nothing is recorded.
    env.svm.warp_to_slot(attested + max + 1);
    assert_custom(env.commit_attested_at(&user, hash(1), 7_000, 5_000, attested), E_STALE_ATTESTATION);
    assert!(env.svm.get_account(&pred_pda(&user.pubkey(), &hash(1))).is_none());

    // Exactly at the limit: accepted.
    let now = env.slot();
    env.commit_attested_at(&user, hash(2), 7_000, 5_000, now - max).expect("attestation at the age limit");

    // A fresh attestation still works after the clock has moved on.
    env.commit(&user, hash(3), 7_000, 5_000).expect("fresh attestation");
}

#[test]
fn commit_rejects_an_attestation_from_the_future() {
    let mut env = Env::new();
    let user = env.user();
    let now = env.slot();
    assert_custom(env.commit_attested_at(&user, hash(1), 7_000, 5_000, now + 1), E_STALE_ATTESTATION);
    assert_custom(env.commit_attested_at(&user, hash(1), 7_000, 5_000, u64::MAX), E_STALE_ATTESTATION);
}

#[test]
fn commit_rejects_out_of_range_probability_and_price() {
    let mut env = Env::new();
    let user = env.user();
    for prob in [0u16, 99, 9_901, 10_000, u16::MAX] {
        assert_custom(env.commit(&user, hash(1), prob, 5_000), E_PROB_RANGE);
    }
    for price in [0u16, 499, 9_501, 10_000, u16::MAX] {
        assert_custom(env.commit(&user, hash(1), 5_000, price), E_PRICE_RANGE);
    }
    // Boundaries are accepted.
    env.commit(&user, hash(2), 100, 500).expect("lower bounds");
    env.commit(&user, hash(3), 9_900, 9_500).expect("upper bounds");
}

#[test]
fn a_prediction_cannot_be_changed_or_repeated() {
    let mut env = Env::new();
    let user = env.user();
    let h = hash(1);
    env.commit(&user, h, 7_000, 5_000).expect("first commit");
    assert!(env.commit(&user, h, 9_900, 5_000).is_err(), "second commit must fail");
    let pred = env.prediction(&user.pubkey(), &h);
    assert_eq!(pred.prob_bps, 7_000, "original prediction is unchanged");
}

#[test]
fn no_commit_after_the_market_is_resolved() {
    let mut env = Env::new();
    let user = env.user();
    let h = hash(1);
    env.resolve(h, YES).expect("resolve");
    assert_custom(env.commit(&user, h, 9_900, 5_000), E_ALREADY_RESOLVED);
}

#[test]
fn commit_rejects_a_substituted_market_result_account() {
    let mut env = Env::new();
    let user = env.user();
    let (resolved, open) = (hash(1), hash(2));
    env.resolve(resolved, YES).expect("resolve");
    // Predict the resolved market while pointing at the open market's (empty) result account.
    let mut ix = commit_ix(&user.pubkey(), &env.oracle.pubkey(), resolved, 9_900, 5_000, env.slot());
    for meta in ix.accounts.iter_mut() {
        if meta.pubkey == market_pda(&resolved) {
            meta.pubkey = market_pda(&open);
        }
    }
    let oracle = env.oracle.insecure_clone();
    assert_custom(send(&mut env.svm, ix, &oracle, &[&oracle, &user]), E_CONSTRAINT_SEEDS);
}

// ------------------------------------------------------------------ resolve attacks

#[test]
fn only_the_oracle_can_resolve() {
    let mut env = Env::new();
    let attacker = env.user();
    let ix = resolve_ix(&attacker.pubkey(), hash(1), YES);
    assert_custom(send(&mut env.svm, ix, &attacker, &[&attacker]), E_NOT_ORACLE);
    let admin = env.admin.insecure_clone();
    let ix = resolve_ix(&admin.pubkey(), hash(1), YES);
    assert_custom(send(&mut env.svm, ix, &admin, &[&admin]), E_NOT_ORACLE);
}

#[test]
fn a_market_resolves_once_and_only_to_yes_or_no() {
    let mut env = Env::new();
    for bad in [0u8, 3, 255] {
        assert_custom(env.resolve(hash(1), bad), E_INVALID_OUTCOME);
    }
    env.resolve(hash(1), YES).expect("resolve");
    assert!(env.resolve(hash(1), NO).is_err(), "outcome cannot be flipped");
    assert!(env.resolve(hash(1), YES).is_err(), "nor re-written");
}

// ------------------------------------------------------------------ score attacks

#[test]
fn cannot_score_before_resolution() {
    let mut env = Env::new();
    let user = env.user();
    env.commit(&user, hash(1), 7_000, 5_000).expect("commit");
    assert_custom(env.score(&user.pubkey(), hash(1), &user), E_ACCOUNT_NOT_INITIALIZED);
    assert_eq!(env.passport(&user.pubkey()).n_scored, 0);
}

#[test]
fn a_prediction_scores_exactly_once() {
    let mut env = Env::new();
    let user = env.user();
    let h = hash(1);
    env.commit(&user, h, 7_000, 5_000).expect("commit");
    env.resolve(h, YES).expect("resolve");
    env.score(&user.pubkey(), h, &user).expect("score");
    let before = env.passport(&user.pubkey());
    for _ in 0..3 {
        assert_custom(env.score(&user.pubkey(), h, &user), E_ALREADY_SCORED);
    }
    let after = env.passport(&user.pubkey());
    assert_eq!((after.n_scored, after.sum_user_brier), (before.n_scored, before.sum_user_brier));
}

#[test]
fn cannot_score_against_another_markets_result() {
    let mut env = Env::new();
    let user = env.user();
    let (mine, other) = (hash(1), hash(2));
    env.commit(&user, mine, 9_900, 5_000).expect("commit");
    env.resolve(other, YES).expect("resolve other market");
    let ix = score_ix_with(pred_pda(&user.pubkey(), &mine), market_pda(&other), passport_pda(&user.pubkey()));
    assert_custom(send(&mut env.svm, ix, &user, &[&user]), E_CONSTRAINT_SEEDS);
}

#[test]
fn cannot_credit_a_score_to_someone_elses_passport() {
    let mut env = Env::new();
    let (good, thief) = (env.user(), env.user());
    let h = hash(1);
    env.commit(&good, h, 9_900, 5_000).expect("commit good");
    env.commit(&thief, hash(2), 5_000, 5_000).expect("thief gets a passport");
    env.resolve(h, YES).expect("resolve");
    let ix = score_ix_with(pred_pda(&good.pubkey(), &h), market_pda(&h), passport_pda(&thief.pubkey()));
    assert_custom(send(&mut env.svm, ix, &thief, &[&thief]), E_CONSTRAINT_SEEDS);
    assert_eq!(env.passport(&thief.pubkey()).n_scored, 0);
}
