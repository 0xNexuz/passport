"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Blip } from "@/components/Blip";
import { TIERS } from "@/components/creatures";
import { api, signedPct } from "@/components/format";

interface Rules { minScored: number; tierBps: [number, number, number] }
// Shown until the live rules load, and if they cannot be read. These are the devnet demo settings.
const FALLBACK: Rules = { minScored: 10, tierBps: [300, 800, 1500] };

const pts = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}`;
const tone = (v: number) => (v > 0.05 ? "var(--green)" : v < -0.05 ? "var(--red)" : "var(--muted)");

/** Two sliders and both outcomes: the same sum the passport uses, small enough to play with. */
function TryIt() {
  const [market, setMarket] = useState(30);
  const [you, setYou] = useState(15);
  const ifYes = ((1 - market / 100) ** 2 - (1 - you / 100) ** 2) * 100;
  const ifNo = ((market / 100) ** 2 - (you / 100) ** 2) * 100;
  const line = you === market
    ? "Same number as the market. You score zero whatever happens."
    : you < market
      ? "You think it is less likely than the market does. You win points if it does not happen, and lose more if it does."
      : "You think it is more likely than the market does. You win points if it happens, and lose more if it does not.";
  return (
    <div className="panel tryit">
      <div className="mono" style={{ color: "var(--red)" }}>Try it</div>
      <div className="two">
        <label className="field"><span className="mono">The market says</span><span className="serif" style={{ fontSize: 40, lineHeight: 1 }}>{market}%</span>
          <input className="range ink" type="range" min={5} max={95} value={market} onChange={(e) => setMarket(Number(e.target.value))} aria-label="The market's chance, in percent" /></label>
        <label className="field"><span className="mono">You say</span><span className="serif" style={{ fontSize: 40, lineHeight: 1, color: "var(--blue)" }}>{you}%</span>
          <input className="range" type="range" min={1} max={99} value={you} onChange={(e) => setYou(Number(e.target.value))} aria-label="Your chance, in percent" /></label>
      </div>
      <div className="two">
        <div className="mini"><span className="muted" style={{ fontSize: 13 }}>If it happens</span><b style={{ color: tone(ifYes) }}>{pts(ifYes)}</b></div>
        <div className="mini"><span className="muted" style={{ fontSize: 13 }}>If it doesn&apos;t</span><b style={{ color: tone(ifNo) }}>{pts(ifNo)}</b></div>
      </div>
      <p style={{ margin: 0, fontSize: 15 }} aria-live="polite">{line}</p>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>Points are the gap between the market&apos;s miss and yours on that one call. Plus means you were closer to what happened.</p>
    </div>
  );
}

function QA({ id, q, children }: { id?: string; q: string; children: React.ReactNode }) {
  return (<div className="qa" id={id}><h3 className="serif">{q}</h3><div className="a">{children}</div></div>);
}

export default function How() {
  const [rules, setRules] = useState<Rules>(FALLBACK);
  useEffect(() => { api<Rules>("/api/rules").then(setRules).catch(() => null); }, []);
  const [t1, t2, t3] = rules.tierBps;
  const n = rules.minScored;

  return (
    <>
      <header className="hero" style={{ paddingBottom: 0 }}>
        <div className="mono">How it works</div>
        <h1 className="rise" style={{ marginTop: 10 }}>You against the market.<br /><em>Scored so luck can&apos;t hide.</em></h1>
        <p className="rise" style={{ animationDelay: ".12s" }}>Three steps to make a call, then exactly how your score, the skill bar and your tier are worked out.</p>
      </header>

      <section className="stage" aria-label="How a call looks">
        <div className="col">
          <div className="fcard glass float" style={{ ["--r" as string]: "-6deg" }}>
            <div className="mono">The market says</div><div className="big">12.5%</div>
            <div className="muted" style={{ fontSize: 14 }}>A real market&apos;s price</div>
          </div>
        </div>
        <div className="grid-paper">
          <div className="glitch"><div className="float" style={{ animationDuration: "7s" }}><Blip size={260} label="Blip, a sleepy pixel creature and the passport mascot" /></div></div>
          <div className="ink-stamp stamp" style={{ position: "absolute", right: -10, top: 22, animationDelay: ".6s" }}>NO STAKE REQUIRED</div>
        </div>
        <div className="col">
          <div className="fcard glass float" style={{ ["--r" as string]: "5deg", animationDelay: "1.2s" }}>
            <div className="mono">You say</div><div className="big" style={{ color: "var(--blue)" }}>9%</div>
            <div className="muted" style={{ fontSize: 14 }}>Stamped on-chain. No edits, ever.</div>
          </div>
        </div>
      </section>

      <section className="section" style={{ paddingTop: 0 }}>
        <div className="mono">The three steps</div>
        <div className="steps" style={{ marginTop: 14 }}>
          {[
            ["A · Call it", "Pick a market,", "set your number.", "Drag one slider to say how likely you think it is. It costs nothing and needs no deposit."],
            ["B · It gets stamped", "Locked next to", "the market's price.", "Your call and the market's price at that moment are written to Solana together. Nobody can change either, including you."],
            ["C · You vs the market", "Beat it", "and it shows.", "When the market resolves, you are scored against that price. Copying the market scores exactly zero."],
          ].map(([k, a, b, body]) => (
            <div className="card lift" key={k}>
              <div className="mono" style={{ color: "var(--red)" }}>{k}</div>
              <h3 className="serif" style={{ margin: 0, fontSize: 30, lineHeight: 1.1 }}>{a} <em>{b}</em></h3>
              <p className="muted" style={{ margin: 0, fontSize: 15 }}>{body}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="scoring" className="section">
        <div className="mono">Scoring</div>
        <h2 className="display">What makes <em>a good call</em></h2>
        <div className="split">
          <div className="prose">
            <p>A good call is one that ends up <strong>closer to what happened than the market&apos;s price was</strong>. Being right is not enough. If the market says 80% and you say 80%, you added nothing, and you score zero.</p>
            <p>Each call is measured by its miss. If something happens, a call of 90% missed by a little and a call of 20% missed by a lot. Misses are squared, so being confidently wrong costs far more than being slightly off.</p>
            <p>Then your miss is compared with the market&apos;s miss on the same question, using the price that was stamped next to your call.</p>
          </div>
          <TryIt />
        </div>
      </section>

      <section className="section">
        <div className="mono">Your questions, answered</div>
        <h2 className="display">The score, the bar <em>and the tiers</em></h2>
        <div className="qas">
          <QA id="skill" q="What is the skill number?">
            <p>It compares all your resolved calls with the market&apos;s prices on the same questions. Add up the market&apos;s misses and add up yours. Skill is how much smaller yours are, as a share of the market&apos;s.</p>
            <ul>
              <li><b style={{ color: "var(--green)" }}>+10%</b> means your misses were 10% smaller than the market&apos;s.</li>
              <li><b>0%</b> means you did exactly as well as the market.</li>
              <li><b style={{ color: "var(--red)" }}>Below zero</b> means the market did better than you.</li>
            </ul>
          </QA>

          <QA id="bar" q="What is the line in the middle of the skill bar?">
            <p>That line is the market. It marks <strong>even</strong>: exactly as good as the market&apos;s own prices.</p>
            <div className="notice" style={{ padding: "14px 16px", borderRadius: 12 }} aria-hidden="true">
              <div className="meter" style={{ marginTop: 6 }}><i style={{ background: "var(--green)", left: "50%", width: "16%" }} /></div>
              <div className="mono" style={{ display: "flex", justifyContent: "space-between", marginTop: 8, fontSize: 10 }}><span>Market beats you</span><span>Even</span><span>You beat market</span></div>
            </div>
            <p>The bar grows to the right in green when you are beating the market, and to the left in red when it is beating you. It is full at 50% either way.</p>
          </QA>

          <QA id="tiers" q="What decides my tier?">
            <p>Two things: how many of your calls have resolved, and your skill number.</p>
            <div className="tiers">
              <div><b>{TIERS[0]}</b><span>Fewer than {n} resolved calls, or skill under {signedPct(t1)}</span></div>
              <div><b>{TIERS[1]}</b><span>{n} or more resolved, skill {signedPct(t1)} or better</span></div>
              <div><b>{TIERS[2]}</b><span>{n} or more resolved, skill {signedPct(t2)} or better</span></div>
              <div><b>{TIERS[3]}</b><span>{n} or more resolved, skill {signedPct(t3)} or better</span></div>
            </div>
            <p className="muted" style={{ fontSize: 13 }}>These are the rules set on-chain for this devnet demo. A real launch would ask for more calls before ranking anyone.</p>
            {n <= 10 ? <p className="muted" style={{ fontSize: 13 }}>How much is luck? In our simulation, someone with no real information still reaches some tier after 10 calls about 3 times in 10, against about 6 in 10 for someone with real information. So an early tier is a hint, not proof. It means more with every call that resolves.</p> : null}
          </QA>

          <QA id="ten" q={`What happens when I reach ${n} resolved calls?`}>
            <p>Your passport gets its tier for the first time, and you move from &ldquo;Warming up&rdquo; onto the ranked board. Before that your skill number still shows, but you stay unranked, because a handful of results is mostly luck.</p>
            <p>Only resolved calls count. A call that is still waiting on its market does not.</p>
          </QA>

          <QA id="down" q="Can my tier go down?">
            <p>Yes. Your tier is worked out again after every call that gets scored, from all your results so far. A run of bad calls pulls your skill down and can drop you a tier. Good calls can lift you back.</p>
          </QA>

          <QA q="When do results show up?">
            <p>After the market is finalized at its source, which can be some hours after the event ends. Your passport then updates by itself. You do not need to do anything.</p>
          </QA>

          <QA q="Can I change or delete a call?">
            <p>No. You get one call per market and it is permanent. That is what makes a passport worth trusting.</p>
          </QA>

          <QA q="Why are some markets missing?">
            <p>A market is only offered when its price is a fair opponent: enough people trading it, a price between 5% and 95%, and an event that has not started. Otherwise beating it would mean little.</p>
          </QA>

          <QA q="Does it cost anything?">
            <p>No. There is nothing to deposit and no real money at stake. This is practice, running on Solana&apos;s test network.</p>
          </QA>

          <QA q="What are the known limits?">
            <p>One person can hold several passports, and calls are public, so they can be copied. Several questions about the same match count as separate calls. We say so openly.</p>
          </QA>
        </div>
      </section>

      <section className="peek" style={{ minHeight: 0, paddingBottom: 34 }}>
        <h2>Ready?<br />Make a call.</h2>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", justifyContent: "center", marginTop: 22 }}>
          <Link href="/#markets" className="btn dark">Pick a market →</Link>
          <Link href="/board" className="btn ghost">See the board</Link>
        </div>
      </section>
    </>
  );
}
