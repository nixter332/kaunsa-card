"use client";
// The first screen for new visitors (no saved cards): "What are you paying for?" answered in one tap across the most-held
// cards, before any setup. Then one next step: pick your own cards, which answers the same question with them.
// Everything is worked out on the phone by the rules engine (no AI). Analytics events fire only on a tap or a typed
// query, never on page load, so link scanners that load the page don't count as people.
import { useEffect, useState } from "react";
import { amountBucket, capture } from "@/lib/analytics";
import { LANDING_CHIPS, popularAnswer, POPULAR_ANSWER_CARDS, readLanding, type LandingRead, type PopularAnswer } from "@/lib/popular";
import { startGuest } from "../actions";
import { IconArrowUp } from "./Icons";
import { rememberReferrer } from "./referral";
import { GoogleSignIn } from "./SignInParts";
import { inr, load, pretty, save } from "./store";

type Shown = { read: Exclude<LandingRead, { kind: "unread" }>; answer: PopularAnswer; text: string; source: "chip" | "typed" };

/** What the answer is about: "Swiggy ₹500", "Zomato (for ₹1,000)", "Everyday spend ₹456". */
function labelOf(s: Shown): string {
  const amount = inr(s.read.lookup.amount);
  if (s.read.kind === "instant") return `${s.read.shop} ${amount}`;
  if (s.read.kind === "shop_only") return `${s.read.shop} (for ${amount})`;
  return `${amount}, shop not recognised`;
}

const SHOWN_ROWS = 3;

export function FirstAnswer({ below }: { below?: React.ReactNode }) {
  const [returning, setReturning] = useState(false);
  const [text, setText] = useState("");
  const [shown, setShown] = useState<Shown | null>(null);
  const [hint, setHint] = useState(false);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    // Someone with saved cards who lost the guest cookie (e.g. after signing out): straight to their usual home screen.
    if (load<string[]>("cs.cards", []).length > 0) {
      setReturning(true);
      void startGuest();
      return;
    }
    const ref = rememberReferrer(window.location.search);
    const source = new URLSearchParams(window.location.search).get("utm_source") ?? undefined;
    // Name kept from the old sign-in screen so the funnel stays comparable over time.
    capture("signin_viewed", { ref, utm_source: source, landing: "first_answer" });
  }, []);

  function answer(q: string, source: Shown["source"], chip?: string) {
    const read = readLanding(q);
    if (source === "typed") capture("landing_query_typed", { read: read.kind, query: q.slice(0, 80) });
    if (read.kind === "unread") {
      setShown(null);
      setHint(true);
      return;
    }
    const ans = popularAnswer(read.lookup);
    setShown({ read, answer: ans, text: q, source });
    setHint(false);
    setShowAll(false);
    const top = ans.best[0];
    capture("popular_answer_shown", {
      source,
      chip,
      read: read.kind,
      merchant: read.lookup.merchant,
      category: read.lookup.category,
      amount_range: amountBucket(read.lookup.amount),
      best_card: top?.cardId,
      best_pct: top?.pct,
      best_inr: top ? Math.round(top.totalInr) : 0,
      tied: ans.best.length,
      none_earns: ans.noneEarns,
    });
  }

  if (returning) {
    return (
      <div className="screen first">
        <p className="muted">Opening your cards…</p>
      </div>
    );
  }

  const rows = shown ? (showAll ? shown.answer.rows : shown.answer.rows.slice(0, SHOWN_ROWS)) : [];
  const hidden = shown ? shown.answer.rows.length - rows.length : 0;
  const bestIds = new Set(shown?.answer.best.map((r) => r.cardId));

  return (
    <div className="first">
      <div className="first-main">
        <header className="first-top">
          <span className="brand">Kaunsa Card</span>
          <GoogleSignIn source="first_answer" className="linkish first-signin">
            Sign in
          </GoogleSignIn>
        </header>
        <h1 className="first-q">What are you paying for?</h1>
        <form
          className="ask"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) answer(text.trim(), "typed");
          }}
        >
          <input
            className="ask-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="e.g. zomato 600"
            aria-label="What are you paying for, with the amount"
            enterKeyHint="go"
          />
          <button className="ask-go" aria-label="Show the best card" disabled={!text.trim()}>
            <IconArrowUp />
          </button>
        </form>
        <div className="chips first-chips" role="group" aria-label="Try one">
          {LANDING_CHIPS.map((c) => (
            <button
              type="button"
              key={c.id}
              className={`chip${shown?.source === "chip" && shown.text === c.text ? " on" : ""}`}
              onClick={() => {
                capture("landing_chip_tapped", { chip: c.id });
                setText(c.text);
                answer(c.text, "chip", c.id);
              }}
            >
              {c.label}
            </button>
          ))}
        </div>

        {hint && <p className="error">Try a shop and an amount, like &ldquo;swiggy 450&rdquo;, or tap one above.</p>}
        {!shown && !hint && <p className="muted small first-lead">Tap one to see which popular card gives the most back. No sign-up.</p>}

        {shown && (
          <section className="pop-answer" aria-live="polite" aria-label="Best of the popular cards">
            <p className="pop-title">
              Best of the popular cards <span className="muted">· {labelOf(shown)}</span>
            </p>
            {shown.answer.noneEarns ? (
              <div className="pop-none">
                <p>
                  <strong>None of these {POPULAR_ANSWER_CARDS.length} earns anything here.</strong>{" "}
                  {/* The engine's own reason; when every card gives the same exclusion, say what's excluded. */}
                  {shown.answer.rows.every((r) => /exclu/i.test(r.reason))
                    ? `Each of them excludes ${pretty(shown.read.lookup.category).toLowerCase()}.`
                    : shown.answer.rows[0]?.reason}
                </p>
              </div>
            ) : (
              <>
                <ul className="pop-rows">
                  {rows.map((r) => (
                    <li key={r.cardId} className={`pop-row${bestIds.has(r.cardId) ? " best" : ""}`}>
                      <span className="pop-name">
                        {r.cardName}
                        {/* Ties all say "Best": the equal green amounts already show the tie, and a short badge doesn't wrap. */}
                        {bestIds.has(r.cardId) && <span className="pop-badge">Best</span>}
                      </span>
                      <span className="pop-value">
                        {inr(r.totalInr)} back <small className="muted">· {r.pct}%</small>
                      </span>
                    </li>
                  ))}
                </ul>
                {hidden > 0 && (
                  <button type="button" className="linkish small" onClick={() => setShowAll(true)}>
                    +{hidden} more {hidden === 1 ? "card" : "cards"}
                  </button>
                )}
              </>
            )}
            <p className="fine">Card rewards only. With your own cards, the answer adds this month&apos;s bank offers and your limits.</p>
          </section>
        )}

        <form action={startGuest} className="onboard-actions sticky first-cta">
          <button
            className="btn primary wide"
            onClick={() => {
              save("cs.pendingQuery", shown ? { text: shown.text } : null);
              const ref = load<string>("cs.referredBy", "") || undefined;
              capture("pick_cards_started", { had_answer: Boolean(shown), answer_source: shown?.source }, true);
              // Kept so the guest funnel stays comparable with the old "Try it now" button.
              capture("guest_started", { ref, from: "first_answer" }, true);
            }}
          >
            {shown ? "Pick your cards for your own answer" : "Pick your cards"}
          </button>
        </form>
      </div>
      <div className="first-below">{below}</div>
    </div>
  );
}
