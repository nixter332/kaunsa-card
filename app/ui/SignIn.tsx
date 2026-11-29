import { recommend } from "@/lib/engine";
import type { Card, Lookup } from "@/lib/types";
import { FirstAnswer } from "./FirstAnswer";
import { cardById } from "./store";
import { Samples, type Sample } from "./Samples";

const SAMPLE_LOOKUPS: { id: string; label: string; lookup: Lookup }[] = [
  // Three payments with three different winners: the point is that no one card wins everywhere.
  { id: "zomato", label: "Zomato ₹600", lookup: { merchant: "zomato", category: "food_delivery", amount: 600, channel: "online", rail: "card" } },
  { id: "myntra", label: "Myntra ₹3,000", lookup: { merchant: "myntra", category: "apparel", amount: 3000, channel: "online", rail: "card" } },
  // Not Amazon (already a chip at the top of the screen). Winners: HSBC Live+, Flipkart Axis, Swiggy HDFC.
  { id: "instamart", label: "Instamart ₹900", lookup: { merchant: "swiggy_instamart", category: "grocery", amount: 900, channel: "online", rail: "card" } },
];

/** The rules engine's real answers for three popular cards (card rules only, no offers or AI). */
function samples(cards: Card[]): Sample[] {
  return SAMPLE_LOOKUPS.map(({ id, label, lookup }) => ({
    id,
    label,
    rows: recommend(cards, lookup)
      .filter((r) => r.usable)
      .map((r) => ({ cardName: r.cardName, valueInr: r.valueInr, pct: r.effectivePct, why: r.reason })),
  }));
}

/**
 * The landing screen for anyone without the guest cookie or a session: drawn on the server so it shows at once, even
 * in LinkedIn's and WhatsApp's in-app browsers. The question and a one-tap answer come first (FirstAnswer); the
 * sample answers and fine print sit below the fold.
 */
export function Landing() {
  const fan = ["flipkart-axis", "swiggy-hdfc", "hsbc-live-plus"].map(cardById).filter((c): c is Card => Boolean(c));
  return (
    <main className="app">
      <FirstAnswer
        below={
          <>
            <h2 className="section-title">More examples</h2>
            <Samples samples={samples(fan)} cardsLabel={fan.map((c) => c.name).join(", ")} />
            <p className="fine center">
              No sign-up needed: your cards and payments stay on this phone. No bank login, ever. Signing in is optional and lets the app read
              anything you type. <a href="/privacy" className="linkish">Privacy policy</a>
            </p>
          </>
        }
      />
    </main>
  );
}
