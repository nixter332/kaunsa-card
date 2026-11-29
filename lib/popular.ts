// The first screen for new visitors: an answer before any setup. "What are you paying for?" is answered across the
// most-held cards (card rules only, same engine, no AI), and then the person picks their own cards.
// No card list here is usage data yet: they're our pick of the most-held cards in India. Replace them with
// `onboarded.cards` counts from PostHog once there are enough people.
import cardsJson from "@/data/cards.json";
import { recommend } from "./engine";
import { instantRead, localParse } from "./localParse";
import type { Card, Lookup } from "./types";

const ALL = cardsJson as Card[];

/** The cards in "Best of the popular cards". */
export const POPULAR_ANSWER_CARDS = ["hdfc-millennia", "sbi-cashback", "amazon-pay-icici", "axis-ace", "flipkart-axis", "swiggy-hdfc"];

/** The 10 cards shown as chips when picking cards (and first in the card list). */
export const COMMON_CARDS = [
  "hdfc-millennia",
  "sbi-cashback",
  "amazon-pay-icici",
  "flipkart-axis",
  "swiggy-hdfc",
  "axis-ace",
  "hdfc-regalia-gold",
  "tata-neu-infinity-hdfc",
  "hsbc-live-plus",
  "sbi-simplyclick",
];

/** Tap-to-try payments on the first screen. Each is read exactly as if it had been typed. */
export const LANDING_CHIPS = [
  { id: "swiggy", label: "Swiggy ₹500", text: "swiggy 500" },
  { id: "amazon", label: "Amazon ₹2,000", text: "amazon 2000" },
  { id: "petrol", label: "Petrol ₹1,000", text: "petrol 1000" },
  { id: "flight", label: "Flight ₹8,000", text: "flight 8000" },
] as const;

/** Amount used when someone types a shop without one ("zomato"), so they still get an answer, labelled as such. */
export const ASSUMED_AMOUNT = 1000;

export type LandingRead =
  /** A known shop and an amount. */
  | { kind: "instant"; lookup: Lookup; shop: string }
  /** A known shop, no amount: answered for ₹1,000. */
  | { kind: "shop_only"; lookup: Lookup; shop: string }
  /** An amount but no shop we know: each card's everyday rate. */
  | { kind: "everyday"; lookup: Lookup }
  | { kind: "unread" };

/** Read what was typed on the device (no AI on this screen). */
export function readLanding(text: string): LandingRead {
  const t = text.trim();
  if (!t) return { kind: "unread" };
  const r = instantRead(t);
  if (r.lookup && r.merchant) return { kind: "instant", lookup: r.lookup, shop: r.merchant.name };
  if (r.merchant) {
    const m = r.merchant;
    return { kind: "shop_only", shop: m.name, lookup: { merchant: m.id, category: m.category, channel: m.channel, rail: "card", amount: ASSUMED_AMOUNT } };
  }
  const local = localParse(t);
  if (local) {
    const { merchantName: _n, ...lookup } = local;
    return { kind: "everyday", lookup };
  }
  return { kind: "unread" };
}

export type PopularRow = { cardId: string; cardName: string; totalInr: number; pct: number; reason: string };
export type PopularAnswer = { rows: PopularRow[]; best: PopularRow[]; noneEarns: boolean };

/** "Best of the popular cards" for a lookup: every popular card, best first. Card rules only (no bank offers). */
export function popularAnswer(lookup: Lookup, cards: Card[] = ALL): PopularAnswer {
  const set = POPULAR_ANSWER_CARDS.map((id) => cards.find((c) => c.id === id)).filter((c): c is Card => Boolean(c));
  const rows = recommend(set, lookup).map((r) => ({
    cardId: r.cardId,
    cardName: r.cardName,
    totalInr: r.usable ? r.totalInr : 0,
    pct: r.usable ? r.effectivePct : 0,
    reason: r.reason,
  }));
  rows.sort((a, b) => b.totalInr - a.totalInr);
  const top = rows[0]?.totalInr ?? 0;
  const noneEarns = top <= 0;
  // Ties count as joint best (Amazon ₹2,000: three cards at ₹100).
  const best = noneEarns ? [] : rows.filter((r) => Math.round(r.totalInr) === Math.round(top));
  return { rows, best, noneEarns };
}
