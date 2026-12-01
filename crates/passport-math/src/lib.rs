//! Pure, dependency-free scoring maths for Forecaster Passport.
//!
//! Every probability is an integer in basis points (bps): 10_000 bps = 100%.
//! The on-chain program and the off-chain tests share this crate, so the
//! scoring logic is written once and tested once.
//!
//! Skill is measured against the market itself. A forecaster who simply
//! copies the market price scores exactly 0 skill and never earns a tier.

/// 100% in basis points.
pub const BPS: u32 = 10_000;
/// Lowest probability of YES a forecaster may commit (1%).
pub const MIN_PROB_BPS: u16 = 100;
/// Highest probability of YES a forecaster may commit (99%).
pub const MAX_PROB_BPS: u16 = 9_900;
/// Markets priced below 5% YES are not scored: the answer is already known.
pub const MIN_MARKET_PRICE_BPS: u16 = 500;
/// Markets priced above 95% YES are not scored for the same reason.
pub const MAX_MARKET_PRICE_BPS: u16 = 9_500;
/// Outcome code written by the oracle when the market resolved YES.
pub const OUTCOME_YES: u8 = 1;
/// Outcome code written by the oracle when the market resolved NO.
pub const OUTCOME_NO: u8 = 2;

/// True when a forecaster's probability is inside the accepted range.
pub fn prediction_in_range(prob_bps: u16) -> bool {
    (MIN_PROB_BPS..=MAX_PROB_BPS).contains(&prob_bps)
}

/// True when the attested market price is inside the scored range.
pub fn market_price_in_range(price_bps: u16) -> bool {
    (MIN_MARKET_PRICE_BPS..=MAX_MARKET_PRICE_BPS).contains(&price_bps)
}

/// Squared error, in bps squared, between a probability of YES and the outcome.
///
/// Returns `None` for a probability above 100% or an unknown outcome code.
/// The largest possible value is 10_000^2 = 100_000_000.
pub fn brier_bps2(prob_yes_bps: u16, outcome: u8) -> Option<u64> {
    if u32::from(prob_yes_bps) > BPS {
        return None;
    }
    let target: i64 = match outcome {
        OUTCOME_YES => i64::from(BPS),
        OUTCOME_NO => 0,
        _ => return None,
    };
    let d = i64::from(prob_yes_bps) - target;
    Some((d * d) as u64)
}

/// `(forecaster error, market error)` for one resolved prediction.
pub fn scores(prob_bps: u16, market_price_bps: u16, outcome: u8) -> Option<(u64, u64)> {
    Some((
        brier_bps2(prob_bps, outcome)?,
        brier_bps2(market_price_bps, outcome)?,
    ))
}

/// Adds one prediction's errors to the running totals without overflow.
pub fn add_scores(
    sum_user: u64,
    sum_market: u64,
    user_error: u64,
    market_error: u64,
) -> Option<(u64, u64)> {
    Some((
        sum_user.checked_add(user_error)?,
        sum_market.checked_add(market_error)?,
    ))
}

/// Brier skill versus the market, in bps: `(1 - user / market) * 10_000`.
///
/// Positive means better than the market, zero means identical, negative means
/// worse. Integer division truncates toward zero. Returns `None` when the
/// market total is zero.
pub fn skill_bps(sum_user: u64, sum_market: u64) -> Option<i32> {
    if sum_market == 0 {
        return None;
    }
    let diff = i128::from(sum_market) - i128::from(sum_user);
    let scaled = diff.checked_mul(i128::from(BPS))? / i128::from(sum_market);
    Some(scaled.clamp(i128::from(i32::MIN), i128::from(i32::MAX)) as i32)
}

/// Tier rules. Stored on-chain in the config account.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct TierThresholds {
    /// Resolved predictions required before any tier is awarded.
    pub min_scored: u32,
    /// Skill (bps) needed for tier 1.
    pub tier1_bps: i32,
    /// Skill (bps) needed for tier 2.
    pub tier2_bps: i32,
    /// Skill (bps) needed for tier 3.
    pub tier3_bps: i32,
}

impl TierThresholds {
    /// Starting values, checked by `examples/calibrate.rs` (a simulation, not real-market evidence).
    /// At 20 resolved predictions about 22% of no-information forecasters still reached a tier by
    /// luck; at 30 that falls to about 18%. Luck at small n cannot be removed, only reduced.
    pub const DEFAULT: Self = Self {
        min_scored: 30,
        tier1_bps: 300,
        tier2_bps: 800,
        tier3_bps: 1_500,
    };

    /// Valid when positive (copying the market earns nothing), ordered and at most 100%.
    pub fn is_valid(&self) -> bool {
        self.min_scored >= 1
            && self.tier1_bps > 0
            && self.tier1_bps <= self.tier2_bps
            && self.tier2_bps <= self.tier3_bps
            && self.tier3_bps <= BPS as i32
    }
}

/// Tier 0 to 3 from the number of resolved predictions and the skill so far.
pub fn tier(n_scored: u32, skill_bps: i32, th: &TierThresholds) -> u8 {
    if n_scored < th.min_scored {
        0
    } else if skill_bps >= th.tier3_bps {
        3
    } else if skill_bps >= th.tier2_bps {
        2
    } else if skill_bps >= th.tier1_bps {
        1
    } else {
        0
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Small deterministic generator so tests need no dependencies.
    struct Rng(u64);
    impl Rng {
        fn next_u64(&mut self) -> u64 {
            self.0 ^= self.0 >> 12;
            self.0 ^= self.0 << 25;
            self.0 ^= self.0 >> 27;
            self.0.wrapping_mul(0x2545_F491_4F6C_DD1D)
        }
        fn unit(&mut self) -> f64 {
            (self.next_u64() >> 11) as f64 / (1u64 << 53) as f64
        }
        fn range(&mut self, lo: u64, hi_inclusive: u64) -> u64 {
            lo + self.next_u64() % (hi_inclusive - lo + 1)
        }
    }

    #[test]
    fn brier_known_values() {
        assert_eq!(brier_bps2(7_000, OUTCOME_YES), Some(9_000_000));
        assert_eq!(brier_bps2(7_000, OUTCOME_NO), Some(49_000_000));
        assert_eq!(brier_bps2(10_000, OUTCOME_YES), Some(0));
        assert_eq!(brier_bps2(0, OUTCOME_NO), Some(0));
        assert_eq!(brier_bps2(0, OUTCOME_YES), Some(100_000_000));
    }

    #[test]
    fn brier_rejects_bad_input() {
        assert_eq!(brier_bps2(10_001, OUTCOME_YES), None);
        assert_eq!(brier_bps2(5_000, 0), None);
        assert_eq!(brier_bps2(5_000, 3), None);
        assert_eq!(brier_bps2(5_000, 255), None);
    }

    #[test]
    fn brier_matches_float_reference_for_every_probability() {
        for p in 0..=10_000u16 {
            for (outcome, y) in [(OUTCOME_YES, 1.0f64), (OUTCOME_NO, 0.0f64)] {
                let reference = (f64::from(p) / 10_000.0 - y).powi(2) * 1e8;
                let got = brier_bps2(p, outcome).unwrap() as f64;
                assert!((got - reference).abs() < 1e-3, "p={p} outcome={outcome}");
            }
        }
    }

    #[test]
    fn scores_pair_matches_components() {
        assert_eq!(
            scores(6_000, 5_000, OUTCOME_YES),
            Some((16_000_000, 25_000_000))
        );
        assert_eq!(scores(6_000, 5_000, 9), None);
        assert_eq!(scores(10_001, 5_000, OUTCOME_YES), None);
    }

    #[test]
    fn copying_the_market_has_exactly_zero_skill() {
        let mut rng = Rng(7);
        let (mut su, mut sm) = (0u64, 0u64);
        for _ in 0..200 {
            let q = rng.range(500, 9_500) as u16;
            let outcome = if rng.unit() < f64::from(q) / 10_000.0 {
                OUTCOME_YES
            } else {
                OUTCOME_NO
            };
            let (u, m) = scores(q, q, outcome).unwrap();
            (su, sm) = add_scores(su, sm, u, m).unwrap();
        }
        assert_eq!(skill_bps(su, sm), Some(0));
    }

    #[test]
    fn copying_the_market_never_earns_a_tier() {
        let th = TierThresholds::DEFAULT;
        assert!(th.is_valid());
        assert_eq!(tier(1_000, 0, &th), 0);
        assert_eq!(tier(1_000, th.tier1_bps - 1, &th), 0);
    }

    #[test]
    fn skill_known_values_and_signs() {
        assert_eq!(skill_bps(0, 100), Some(10_000));
        assert_eq!(skill_bps(100, 100), Some(0));
        assert_eq!(skill_bps(50, 100), Some(5_000));
        assert_eq!(skill_bps(150, 100), Some(-5_000));
        assert_eq!(skill_bps(1, 0), None);
    }

    #[test]
    fn skill_matches_float_reference_on_random_histories() {
        let mut rng = Rng(42);
        for _ in 0..2_000 {
            let n = rng.range(1, 60);
            let (mut su, mut sm) = (0u64, 0u64);
            for _ in 0..n {
                let q = rng.range(500, 9_500) as u16;
                let p = rng.range(100, 9_900) as u16;
                let outcome = if rng.unit() < 0.5 { OUTCOME_YES } else { OUTCOME_NO };
                let (u, m) = scores(p, q, outcome).unwrap();
                (su, sm) = add_scores(su, sm, u, m).unwrap();
            }
            let reference = (1.0 - su as f64 / sm as f64) * 10_000.0;
            let got = f64::from(skill_bps(su, sm).unwrap());
            assert!((got - reference).abs() <= 1.0, "got={got} reference={reference}");
        }
    }

    #[test]
    fn skill_never_panics_or_overflows_at_extremes() {
        assert!(skill_bps(u64::MAX, 1).is_some());
        assert!(skill_bps(0, u64::MAX).is_some());
        assert!(skill_bps(u64::MAX, u64::MAX).is_some());
        assert_eq!(skill_bps(u64::MAX, 1), Some(i32::MIN));
    }

    #[test]
    fn add_scores_reports_overflow() {
        assert_eq!(add_scores(u64::MAX, 0, 1, 0), None);
        assert_eq!(add_scores(0, u64::MAX, 0, 1), None);
        assert_eq!(add_scores(1, 2, 3, 4), Some((4, 6)));
    }

    #[test]
    fn running_totals_for_the_largest_realistic_history_fit_in_u64() {
        // 4 billion predictions at the worst possible error each.
        let worst = 100_000_000u64;
        assert!(worst.checked_mul(u64::from(u32::MAX)).is_some());
    }

    #[test]
    fn tier_boundaries() {
        let th = TierThresholds::DEFAULT;
        let n = th.min_scored;
        assert_eq!(tier(n - 1, 9_000, &th), 0);
        assert_eq!(tier(n, th.tier1_bps - 1, &th), 0);
        assert_eq!(tier(n, th.tier1_bps, &th), 1);
        assert_eq!(tier(n, th.tier2_bps - 1, &th), 1);
        assert_eq!(tier(n, th.tier2_bps, &th), 2);
        assert_eq!(tier(n, th.tier3_bps - 1, &th), 2);
        assert_eq!(tier(n, th.tier3_bps, &th), 3);
        assert_eq!(tier(n, i32::MIN, &th), 0);
    }

    #[test]
    fn threshold_validation() {
        let ok = TierThresholds::DEFAULT;
        assert!(ok.is_valid());
        assert!(!TierThresholds { min_scored: 0, ..ok }.is_valid());
        assert!(!TierThresholds { tier1_bps: 0, ..ok }.is_valid());
        assert!(!TierThresholds { tier1_bps: -5, ..ok }.is_valid());
        assert!(!TierThresholds { tier2_bps: ok.tier1_bps - 1, ..ok }.is_valid());
        assert!(!TierThresholds { tier3_bps: ok.tier2_bps - 1, ..ok }.is_valid());
        assert!(!TierThresholds { tier3_bps: 10_001, ..ok }.is_valid());
    }

    #[test]
    fn range_guards() {
        assert!(!prediction_in_range(99));
        assert!(prediction_in_range(100));
        assert!(prediction_in_range(9_900));
        assert!(!prediction_in_range(9_901));
        assert!(!market_price_in_range(499));
        assert!(market_price_in_range(500));
        assert!(market_price_in_range(9_500));
        assert!(!market_price_in_range(9_501));
    }
}
