//! Monte Carlo calibration of the tier thresholds.
//!
//! Run: `cargo run --release -p passport-math --example calibrate`
//! The devnet demo ranks after 10 resolved calls instead of 30. To see what that does:
//! `MIN_SCORED=10 cargo run --release -p passport-math --example calibrate`
//!
//! Simulated world: the market price q is calibrated on average, but the true
//! probability r differs from q by N(0, EDGE_SD). A forecaster with information
//! predicts r. A forecaster with none predicts q plus noise, or guesses at random.
//! This is a SIMULATION, not evidence about real markets or real people.

use passport_math::*;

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
    fn normal(&mut self) -> f64 {
        let u1 = self.unit().max(1e-12);
        let u2 = self.unit();
        (-2.0 * u1.ln()).sqrt() * (2.0 * std::f64::consts::PI * u2).cos()
    }
}

#[derive(Clone, Copy)]
enum Kind {
    /// Predicts the true probability (has real information).
    Informed,
    /// Predicts the market price plus noise (no information).
    NoisyCopy(f64),
    /// Guesses uniformly between 1% and 99%.
    RandomGuess,
}

fn to_bps(p: f64, lo: u16, hi: u16) -> u16 {
    ((p * 10_000.0).round() as i64).clamp(i64::from(lo), i64::from(hi)) as u16
}

fn skill_after(rng: &mut Rng, kind: Kind, n: u32, edge_sd: f64) -> i32 {
    let (mut su, mut sm) = (0u64, 0u64);
    for _ in 0..n {
        let q = 0.05 + 0.90 * rng.unit();
        let r = (q + edge_sd * rng.normal()).clamp(0.01, 0.99);
        let outcome = if rng.unit() < r { OUTCOME_YES } else { OUTCOME_NO };
        let pred = match kind {
            Kind::Informed => r,
            Kind::NoisyCopy(sd) => q + sd * rng.normal(),
            Kind::RandomGuess => 0.01 + 0.98 * rng.unit(),
        };
        let p_bps = to_bps(pred, MIN_PROB_BPS, MAX_PROB_BPS);
        let q_bps = to_bps(q, MIN_MARKET_PRICE_BPS, MAX_MARKET_PRICE_BPS);
        let (u, m) = scores(p_bps, q_bps, outcome).unwrap();
        (su, sm) = add_scores(su, sm, u, m).unwrap();
    }
    skill_bps(su, sm).unwrap_or(0)
}

fn main() {
    const TRIALS: u32 = 20_000;
    const EDGE_SD: f64 = 0.10;
    let mut th = TierThresholds::DEFAULT;
    if let Some(n) = std::env::var("MIN_SCORED").ok().and_then(|v| v.parse().ok()) {
        th.min_scored = n;
    }
    println!(
        "thresholds: min_scored={} t1={} t2={} t3={} bps   edge_sd={EDGE_SD}   trials={TRIALS}",
        th.min_scored, th.tier1_bps, th.tier2_bps, th.tier3_bps
    );
    println!("share of simulated forecasters reaching each tier at n resolved predictions\n");
    println!("{:<18}{:>5}{:>9}{:>9}{:>9}{:>9}   median skill", "forecaster", "n", "tier0", "tier1", "tier2", "tier3");

    let kinds: [(&str, Kind); 4] = [
        ("copy market +-3%", Kind::NoisyCopy(0.03)),
        ("copy market +-10%", Kind::NoisyCopy(0.10)),
        ("random guesser", Kind::RandomGuess),
        ("informed", Kind::Informed),
    ];
    let mut rng = Rng(0x00C0_FFEE);
    for (name, kind) in kinds {
        for n in [10u32, 20, 30, 50, 100] {
            let mut counts = [0u32; 4];
            let mut skills = Vec::with_capacity(TRIALS as usize);
            for _ in 0..TRIALS {
                let s = skill_after(&mut rng, kind, n, EDGE_SD);
                counts[tier(n, s, &th) as usize] += 1;
                skills.push(s);
            }
            skills.sort_unstable();
            let pct = |c: u32| f64::from(c) / f64::from(TRIALS) * 100.0;
            println!(
                "{:<18}{:>5}{:>8.1}%{:>8.1}%{:>8.1}%{:>8.1}%   {:>6}",
                name,
                n,
                pct(counts[0]),
                pct(counts[1]),
                pct(counts[2]),
                pct(counts[3]),
                skills[skills.len() / 2]
            );
        }
        println!();
    }
}
