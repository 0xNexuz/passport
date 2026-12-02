//! Forecaster Passport on-chain program.
//!
//! A forecaster commits a probability for a real prediction market. The oracle
//! (a server key) co-signs the transaction and so attests the market price and that
//! the market was open. After the market resolves, the oracle records the outcome and
//! anyone can score the prediction. Scoring maths lives in `passport-math`.
//!
//! See README for what is and is not verified.

use anchor_lang::prelude::*;
use passport_math as pm;

declare_id!("C9U6SQGK8AkDGPZv3miYz7GZj7Pi795hiBrbWSztXZ8W");

const CONFIG_SEED: &[u8] = b"config";
const MARKET_SEED: &[u8] = b"market";
const PRED_SEED: &[u8] = b"pred";
const PASSPORT_SEED: &[u8] = b"passport";
const TICKER_SEED: &[u8] = b"ticker";
const MAX_TICKER_LEN: usize = 64;
/// How old the oracle's price attestation may be when a commit lands, in slots (about 30 seconds).
/// Without this, a user could collect several signed prices, wait, and send only the one the
/// market has since moved away from in their favour. Slots, not wall-clock time, so that server
/// and cluster clocks never have to agree.
pub const MAX_ATTESTATION_AGE_SLOTS: u64 = 75;

#[program]
pub mod passport {
    use super::*;

    /// One-time setup. Whoever calls this first becomes admin, so call it in the same
    /// session as the deploy.
    pub fn initialize_config(
        ctx: Context<InitializeConfig>,
        oracle: Pubkey,
        min_scored: u32,
        tier1_bps: i32,
        tier2_bps: i32,
        tier3_bps: i32,
    ) -> Result<()> {
        let th = pm::TierThresholds { min_scored, tier1_bps, tier2_bps, tier3_bps };
        require!(th.is_valid(), PassportError::InvalidThresholds);
        let c = &mut ctx.accounts.config;
        c.admin = ctx.accounts.admin.key();
        c.oracle = oracle;
        c.min_scored = min_scored;
        c.tier1_bps = tier1_bps;
        c.tier2_bps = tier2_bps;
        c.tier3_bps = tier3_bps;
        c.bump = ctx.bumps.config;
        Ok(())
    }

    /// Admin replaces the oracle key and tier rules (for example after a key leak).
    /// New tier rules apply from each passport's next scored prediction; stored tiers are
    /// not recomputed retroactively.
    pub fn update_config(
        ctx: Context<UpdateConfig>,
        oracle: Pubkey,
        min_scored: u32,
        tier1_bps: i32,
        tier2_bps: i32,
        tier3_bps: i32,
    ) -> Result<()> {
        let th = pm::TierThresholds { min_scored, tier1_bps, tier2_bps, tier3_bps };
        require!(th.is_valid(), PassportError::InvalidThresholds);
        let c = &mut ctx.accounts.config;
        c.oracle = oracle;
        c.min_scored = min_scored;
        c.tier1_bps = tier1_bps;
        c.tier2_bps = tier2_bps;
        c.tier3_bps = tier3_bps;
        emit!(ConfigUpdated { oracle, min_scored, tier1_bps, tier2_bps, tier3_bps });
        Ok(())
    }

    /// Record which market a hash stands for, so anyone can look a prediction's market up
    /// on-chain. Permissionless and repeatable: the program itself checks that
    /// `market_hash == sha256("kalshi:" + ticker)`, so a wrong mapping cannot be stored.
    pub fn register_market(
        ctx: Context<RegisterMarket>,
        market_hash: [u8; 32],
        ticker: String,
    ) -> Result<()> {
        require!(
            !ticker.is_empty() && ticker.len() <= MAX_TICKER_LEN,
            PassportError::InvalidTicker
        );
        let expected = solana_sha256_hasher::hashv(&[b"kalshi:", ticker.as_bytes()]);
        require!(expected.to_bytes() == market_hash, PassportError::InvalidTicker);
        let info = &mut ctx.accounts.market_info;
        info.market_hash = market_hash;
        info.ticker = ticker;
        info.bump = ctx.bumps.market_info;
        Ok(())
    }

    /// Commit a prediction. Both the user and the oracle must sign. The oracle signature
    /// attests `market_price_bps`, that the market was open, and the slot at which it read the
    /// price (`attested_slot`). The commit must land within `MAX_ATTESTATION_AGE_SLOTS` of that
    /// slot. The oracle pays rent.
    pub fn commit_prediction(
        ctx: Context<CommitPrediction>,
        market_hash: [u8; 32],
        prob_bps: u16,
        market_price_bps: u16,
        attested_slot: u64,
    ) -> Result<()> {
        require!(pm::prediction_in_range(prob_bps), PassportError::ProbabilityOutOfRange);
        require!(pm::market_price_in_range(market_price_bps), PassportError::MarketPriceOutOfRange);

        let clock = Clock::get()?;
        require!(
            attested_slot <= clock.slot && clock.slot - attested_slot <= MAX_ATTESTATION_AGE_SLOTS,
            PassportError::StaleAttestation
        );

        // The market must not already have a recorded result.
        let mr = &ctx.accounts.market_result;
        require!(
            mr.owner == &System::id() && mr.data_is_empty(),
            PassportError::MarketAlreadyResolved
        );

        let user = ctx.accounts.user.key();

        let p = &mut ctx.accounts.prediction;
        p.user = user;
        p.market_hash = market_hash;
        p.prob_bps = prob_bps;
        p.market_price_bps = market_price_bps;
        p.committed_at = clock.unix_timestamp;
        p.committed_slot = clock.slot;
        p.scored = false;
        p.bump = ctx.bumps.prediction;

        let pass = &mut ctx.accounts.passport;
        if pass.user == Pubkey::default() {
            pass.user = user;
            pass.bump = ctx.bumps.passport;
        }

        emit!(PredictionCommitted { user, market_hash, prob_bps, market_price_bps });
        Ok(())
    }

    /// Oracle records the final outcome of a market, once.
    pub fn resolve_market(
        ctx: Context<ResolveMarket>,
        market_hash: [u8; 32],
        outcome: u8,
    ) -> Result<()> {
        require!(
            outcome == pm::OUTCOME_YES || outcome == pm::OUTCOME_NO,
            PassportError::InvalidOutcome
        );
        let m = &mut ctx.accounts.market_result;
        m.market_hash = market_hash;
        m.outcome = outcome;
        m.resolved_at = Clock::get()?.unix_timestamp;
        m.bump = ctx.bumps.market_result;
        emit!(MarketResolved { market_hash, outcome });
        Ok(())
    }

    /// Anyone can score a prediction once its market is resolved. Scores once only.
    pub fn score_prediction(ctx: Context<ScorePrediction>) -> Result<()> {
        let pred = &mut ctx.accounts.prediction;
        require!(!pred.scored, PassportError::AlreadyScored);

        let (user_err, market_err) = pm::scores(
            pred.prob_bps,
            pred.market_price_bps,
            ctx.accounts.market_result.outcome,
        )
        .ok_or(PassportError::InvalidOutcome)?;

        let pass = &mut ctx.accounts.passport;
        let (su, sm) = pm::add_scores(pass.sum_user_brier, pass.sum_market_brier, user_err, market_err)
            .ok_or(PassportError::MathOverflow)?;
        pass.sum_user_brier = su;
        pass.sum_market_brier = sm;
        pass.n_scored = pass.n_scored.checked_add(1).ok_or(PassportError::MathOverflow)?;
        pass.skill_bps = pm::skill_bps(su, sm).ok_or(PassportError::MathOverflow)?;

        let c = &ctx.accounts.config;
        let th = pm::TierThresholds {
            min_scored: c.min_scored,
            tier1_bps: c.tier1_bps,
            tier2_bps: c.tier2_bps,
            tier3_bps: c.tier3_bps,
        };
        pass.tier = pm::tier(pass.n_scored, pass.skill_bps, &th);
        pred.scored = true;

        emit!(PredictionScored {
            user: pred.user,
            market_hash: pred.market_hash,
            n_scored: pass.n_scored,
            skill_bps: pass.skill_bps,
            tier: pass.tier,
        });
        Ok(())
    }
}

// ---------------------------------------------------------------- accounts

#[account]
#[derive(InitSpace)]
pub struct Config {
    pub admin: Pubkey,
    pub oracle: Pubkey,
    pub min_scored: u32,
    pub tier1_bps: i32,
    pub tier2_bps: i32,
    pub tier3_bps: i32,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct MarketResult {
    pub market_hash: [u8; 32],
    pub outcome: u8,
    pub resolved_at: i64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct MarketInfo {
    pub market_hash: [u8; 32],
    #[max_len(64)]
    pub ticker: String,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Prediction {
    pub user: Pubkey,
    pub market_hash: [u8; 32],
    pub prob_bps: u16,
    pub market_price_bps: u16,
    pub committed_at: i64,
    pub committed_slot: u64,
    pub scored: bool,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Passport {
    pub user: Pubkey,
    pub n_scored: u32,
    pub sum_user_brier: u64,
    pub sum_market_brier: u64,
    pub skill_bps: i32,
    pub tier: u8,
    pub bump: u8,
}

// ---------------------------------------------------------------- contexts

#[derive(Accounts)]
pub struct InitializeConfig<'info> {
    #[account(
        init,
        payer = admin,
        space = 8 + Config::INIT_SPACE,
        seeds = [CONFIG_SEED],
        bump
    )]
    pub config: Account<'info, Config>,
    #[account(mut)]
    pub admin: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct UpdateConfig<'info> {
    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(address = config.admin @ PassportError::NotAdmin)]
    pub admin: Signer<'info>,
}

#[derive(Accounts)]
#[instruction(market_hash: [u8; 32])]
pub struct RegisterMarket<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(
        init_if_needed,
        payer = payer,
        space = 8 + MarketInfo::INIT_SPACE,
        seeds = [TICKER_SEED, market_hash.as_ref()],
        bump
    )]
    pub market_info: Account<'info, MarketInfo>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(market_hash: [u8; 32])]
pub struct CommitPrediction<'info> {
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    /// The forecaster. Signs to prove the prediction is theirs.
    pub user: Signer<'info>,
    /// The oracle co-signs, attesting the price and that the market was open. Pays rent.
    #[account(mut, address = config.oracle @ PassportError::NotOracle)]
    pub oracle: Signer<'info>,
    #[account(
        init,
        payer = oracle,
        space = 8 + Prediction::INIT_SPACE,
        seeds = [PRED_SEED, user.key().as_ref(), market_hash.as_ref()],
        bump
    )]
    pub prediction: Account<'info, Prediction>,
    #[account(
        init_if_needed,
        payer = oracle,
        space = 8 + Passport::INIT_SPACE,
        seeds = [PASSPORT_SEED, user.key().as_ref()],
        bump
    )]
    pub passport: Account<'info, Passport>,
    /// CHECK: seeds are verified; must be empty and system-owned (market not yet resolved).
    #[account(seeds = [MARKET_SEED, market_hash.as_ref()], bump)]
    pub market_result: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(market_hash: [u8; 32])]
pub struct ResolveMarket<'info> {
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(mut, address = config.oracle @ PassportError::NotOracle)]
    pub oracle: Signer<'info>,
    #[account(
        init,
        payer = oracle,
        space = 8 + MarketResult::INIT_SPACE,
        seeds = [MARKET_SEED, market_hash.as_ref()],
        bump
    )]
    pub market_result: Account<'info, MarketResult>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ScorePrediction<'info> {
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(
        mut,
        seeds = [PRED_SEED, prediction.user.as_ref(), prediction.market_hash.as_ref()],
        bump = prediction.bump
    )]
    pub prediction: Account<'info, Prediction>,
    #[account(
        seeds = [MARKET_SEED, prediction.market_hash.as_ref()],
        bump = market_result.bump
    )]
    pub market_result: Account<'info, MarketResult>,
    #[account(
        mut,
        seeds = [PASSPORT_SEED, prediction.user.as_ref()],
        bump = passport.bump
    )]
    pub passport: Account<'info, Passport>,
}

// ---------------------------------------------------------------- events

#[event]
pub struct ConfigUpdated {
    pub oracle: Pubkey,
    pub min_scored: u32,
    pub tier1_bps: i32,
    pub tier2_bps: i32,
    pub tier3_bps: i32,
}

#[event]
pub struct PredictionCommitted {
    pub user: Pubkey,
    pub market_hash: [u8; 32],
    pub prob_bps: u16,
    pub market_price_bps: u16,
}

#[event]
pub struct MarketResolved {
    pub market_hash: [u8; 32],
    pub outcome: u8,
}

#[event]
pub struct PredictionScored {
    pub user: Pubkey,
    pub market_hash: [u8; 32],
    pub n_scored: u32,
    pub skill_bps: i32,
    pub tier: u8,
}

// ---------------------------------------------------------------- errors

#[error_code]
pub enum PassportError {
    #[msg("Tier thresholds must be positive, ordered and at most 10000 bps")]
    InvalidThresholds,
    #[msg("Probability must be between 100 and 9900 bps")]
    ProbabilityOutOfRange,
    #[msg("Market price must be between 500 and 9500 bps")]
    MarketPriceOutOfRange,
    #[msg("Market already has a recorded result")]
    MarketAlreadyResolved,
    #[msg("Outcome must be 1 (yes) or 2 (no)")]
    InvalidOutcome,
    #[msg("Prediction already scored")]
    AlreadyScored,
    #[msg("Only the oracle may do this")]
    NotOracle,
    #[msg("Arithmetic overflow")]
    MathOverflow,
    #[msg("Only the admin may do this")]
    NotAdmin,
    #[msg("Ticker is empty, too long, or does not match the market hash")]
    InvalidTicker,
    #[msg("The price attestation is too old or from the future; request a fresh one")]
    StaleAttestation,
}
