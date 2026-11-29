// @vitest-environment jsdom
// The first screen for new visitors: an answer in one tap across the popular cards, then picking your own cards,
// which answers the same question with them. Events fire only on taps and typed queries.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ph = vi.hoisted(() => {
  process.env.NEXT_PUBLIC_POSTHOG_KEY = "phc_test";
  return {
    init: vi.fn(),
    capture: vi.fn(),
    identify: vi.fn(),
    get_distinct_id: vi.fn(() => "anon-device-id"),
    setPersonProperties: vi.fn(),
    reset: vi.fn(),
    opt_in_capturing: vi.fn(),
    opt_out_capturing: vi.fn(),
  };
});
vi.mock("posthog-js", () => ({ default: ph }));
const actions = vi.hoisted(() => ({ signInWithGoogle: vi.fn(), signOutOfApp: vi.fn(), startGuest: vi.fn() }));
vi.mock("../app/actions", () => actions);

import { App } from "../app/ui/App";
import { Landing } from "../app/ui/SignIn";
import cardsJson from "../data/cards.json";
import { recommend } from "../lib/engine";
import { COMMON_CARDS, LANDING_CHIPS, popularAnswer, POPULAR_ANSWER_CARDS, readLanding } from "../lib/popular";
import type { Card, Lookup } from "../lib/types";

const CARDS = cardsJson as Card[];
const NEW_EVENTS = ["landing_chip_tapped", "landing_query_typed", "popular_answer_shown", "pick_cards_started", "first_own_lookup"];
const sent = (event: string) => ph.capture.mock.calls.filter((c) => c[0] === event);
const props = (event: string) => sent(event).map((c) => c[1] as Record<string, unknown>);
const ua = (s: string) => Object.defineProperty(window.navigator, "userAgent", { value: s, configurable: true });

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  ua("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36");
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {} }));
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 500 })));
  window.history.replaceState(null, "", "/");
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("reading and answering (no AI)", () => {
  it("every chip is read on the device as a known shop and an amount", () => {
    for (const c of LANDING_CHIPS) expect(readLanding(c.text).kind, c.text).toBe("instant");
    const flight = readLanding("flight 8000");
    expect(flight.kind === "instant" && flight.lookup).toMatchObject({ merchant: "flight", category: "travel", amount: 8000 });
  });

  it("a named travel site still beats the word flight", () => {
    const r = readLanding("makemytrip flight 8000");
    expect(r.kind === "instant" && r.lookup.merchant).toBe("makemytrip");
  });

  it("a shop without an amount is answered for ₹1,000; unknown shops get everyday rates; nonsense gets nothing", () => {
    expect(readLanding("zomato")).toMatchObject({ kind: "shop_only", lookup: { merchant: "zomato", amount: 1000 } });
    expect(readLanding("eatclub 456")).toMatchObject({ kind: "everyday", lookup: { category: "other", amount: 456 } });
    expect(readLanding("asdf").kind).toBe("unread");
  });

  it("the popular answer is exactly the rules engine's, over the six popular cards", () => {
    const lookup: Lookup = { merchant: "swiggy_food", category: "food_delivery", amount: 500, channel: "online", rail: "card" };
    const set = POPULAR_ANSWER_CARDS.map((id) => CARDS.find((c) => c.id === id)!);
    expect(set.every(Boolean)).toBe(true);
    const engine = recommend(set, lookup).filter((r) => r.usable);
    const ans = popularAnswer(lookup);
    expect(ans.rows).toHaveLength(6);
    expect(ans.best[0].totalInr).toBe(Math.max(...engine.map((r) => r.totalInr)));
    expect(ans.best[0].cardId).toBe("swiggy-hdfc");
  });

  it("ties are joint best, and petrol earns nothing on any of the six", () => {
    const amazon = readLanding("amazon 2000");
    expect(amazon.kind !== "unread" && popularAnswer(amazon.lookup).best.length).toBeGreaterThan(1);
    const petrol = readLanding("petrol 1000");
    const ans = petrol.kind !== "unread" ? popularAnswer(petrol.lookup) : undefined;
    expect(ans?.noneEarns).toBe(true);
    expect(ans?.rows[0].reason).toBeTruthy();
  });
});

describe("first screen", () => {
  it("loading the page fires none of the new events (bots and link scanners don't count)", () => {
    render(<Landing />);
    for (const e of NEW_EVENTS) expect(sent(e), e).toHaveLength(0);
    expect(screen.getByRole("heading", { name: /what are you paying for/i })).toBeTruthy();
    expect(LANDING_CHIPS.every((c) => screen.getByRole("button", { name: c.label }))).toBe(true);
  });

  it("one tap on a chip shows the best of the popular cards, top 3 first", () => {
    render(<Landing />);
    fireEvent.click(screen.getByRole("button", { name: "Swiggy ₹500" }));
    const answer = screen.getByRole("region", { name: /best of the popular cards/i });
    expect(within(answer).getAllByRole("listitem")).toHaveLength(3);
    expect(within(answer).getByText("Swiggy HDFC Bank")).toBeTruthy();
    expect(within(answer).getByText("Best")).toBeTruthy();
    fireEvent.click(within(answer).getByRole("button", { name: "+3 more cards" }));
    expect(within(answer).getAllByRole("listitem")).toHaveLength(6);
    expect(props("landing_chip_tapped")).toEqual([{ chip: "swiggy" }]);
    expect(props("popular_answer_shown")[0]).toMatchObject({ source: "chip", chip: "swiggy", best_card: "swiggy-hdfc", none_earns: false });
    expect(screen.getByRole("button", { name: "Pick your cards for your own answer" })).toBeTruthy();
  });

  it("Amazon marks every tied card Best; Petrol says none of the six earns, in the engine's words", () => {
    render(<Landing />);
    fireEvent.click(screen.getByRole("button", { name: "Amazon ₹2,000" }));
    expect(screen.getAllByText("Best").length).toBeGreaterThan(1);
    fireEvent.click(screen.getByRole("button", { name: "Petrol ₹1,000" }));
    expect(screen.getByText(/none of these 6 earns anything here/i)).toBeTruthy();
    expect(screen.getByText(/each of them excludes fuel/i)).toBeTruthy();
    expect(props("popular_answer_shown")[1]).toMatchObject({ chip: "petrol", none_earns: true, best_inr: 0 });
  });

  it("typing a shop alone answers for ₹1,000; nonsense gets a hint and no answer", () => {
    render(<Landing />);
    const input = screen.getByLabelText(/what are you paying for/i);
    fireEvent.change(input, { target: { value: "zomato" } });
    fireEvent.submit(input.closest("form")!);
    expect(screen.getByText(/zomato \(for ₹1,000\)/i)).toBeTruthy();
    expect(props("landing_query_typed")[0]).toEqual({ read: "shop_only", query: "zomato" });
    fireEvent.change(input, { target: { value: "asdf" } });
    fireEvent.submit(input.closest("form")!);
    expect(screen.getByText(/try a shop and an amount/i)).toBeTruthy();
    expect(screen.queryByRole("region", { name: /best of the popular cards/i })).toBeNull();
    expect(props("landing_query_typed")[1]).toEqual({ read: "unread", query: "asdf" });
    expect(sent("popular_answer_shown")).toHaveLength(1);
  });

  it("Pick your cards keeps the question for later and starts a guest", async () => {
    render(<Landing />);
    fireEvent.click(screen.getByRole("button", { name: "Flight ₹8,000" }));
    fireEvent.click(screen.getByRole("button", { name: "Pick your cards for your own answer" }));
    expect(JSON.parse(localStorage.getItem("cs.pendingQuery")!)).toEqual({ text: "flight 8000" });
    expect(props("pick_cards_started")).toEqual([{ had_answer: true, answer_source: "chip" }]);
    await waitFor(() => expect(actions.startGuest).toHaveBeenCalled());
  });

  it("someone with saved cards goes straight to their app, with no landing events", async () => {
    localStorage.setItem("cs.cards", JSON.stringify(["axis-ace"]));
    render(<Landing />);
    expect(screen.getByText(/opening your cards/i)).toBeTruthy();
    await waitFor(() => expect(actions.startGuest).toHaveBeenCalled());
    expect(sent("signin_viewed")).toHaveLength(0);
  });
});

describe("picking cards, then the first own answer", () => {
  const pickAndFinish = () => {
    fireEvent.click(screen.getByRole("button", { name: "HDFC Millennia" }));
    fireEvent.click(screen.getByRole("button", { name: "Swiggy HDFC Bank" }));
  };

  it("the 10 most common cards are chips; search and 'All cards' open the full list", () => {
    render(<App />);
    const chips = screen.getByRole("group", { name: /most common cards/i });
    expect(within(chips).getAllByRole("button")).toHaveLength(COMMON_CARDS.length);
    expect(screen.queryByRole("list")).toBeNull();
    fireEvent.change(screen.getByLabelText(/search cards/i), { target: { value: "atlas" } });
    expect(within(screen.getByRole("list")).getByText("Axis Bank Atlas")).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/search cards/i), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: /all \d+ cards/i }));
    expect(within(screen.getByRole("list")).getAllByRole("listitem").length).toBeGreaterThan(30);
  });

  it("a picked card's condition (Amazon Prime) shows under the chips", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Amazon Pay ICICI" }));
    expect(screen.getByText(/amazon pay icici: .*prime/i)).toBeTruthy();
  });

  it("Done answers the first screen's question with their own cards, and counts the first own lookup once", () => {
    localStorage.setItem("cs.pendingQuery", JSON.stringify({ text: "swiggy 500" }));
    render(<App />);
    expect(screen.getByText(/then we'll answer “swiggy 500” with your cards/i)).toBeTruthy();
    pickAndFinish();
    fireEvent.click(screen.getByRole("button", { name: /show my answer \(2 cards\)/i }));
    expect(screen.getByRole("button", { name: /new payment/i })).toBeTruthy();
    expect(props("lookup")[0]).toMatchObject({ source: "landing", parser: "instant", best_card: "swiggy-hdfc" });
    expect(props("first_own_lookup")).toHaveLength(1);
    expect(props("first_own_lookup")[0]).toMatchObject({ source: "landing", from_landing: true, cards_held: 2, guest: true });
    expect(localStorage.getItem("cs.pendingQuery")).toBeNull();
    // The next lookup is an ordinary one.
    fireEvent.click(screen.getByRole("button", { name: /new payment/i }));
    const input = screen.getByLabelText(/describe the payment/i);
    fireEvent.change(input, { target: { value: "zomato 600" } });
    fireEvent.submit(input.closest("form")!);
    expect(sent("lookup")).toHaveLength(2);
    expect(sent("first_own_lookup")).toHaveLength(1);
  });

  it("without a question from the first screen, Done lands on the playbook; the first lookup later still counts", () => {
    render(<App />);
    pickAndFinish();
    fireEvent.click(screen.getByRole("button", { name: /show the best card for each spend/i }));
    expect(sent("playbook_viewed")).toHaveLength(1);
    expect(sent("first_own_lookup")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: /^pay$/i }));
    const input = screen.getByLabelText(/describe the payment/i);
    fireEvent.change(input, { target: { value: "zomato 600" } });
    fireEvent.submit(input.closest("form")!);
    expect(props("first_own_lookup")[0]).toMatchObject({ source: "text", from_landing: false });
  });

  it("someone who left the picker mid-way comes back to it, picks kept, question still waiting", () => {
    localStorage.setItem("cs.pendingQuery", JSON.stringify({ text: "swiggy 500" }));
    localStorage.setItem("cs.cards", JSON.stringify(["hdfc-millennia"]));
    render(<App />);
    expect(screen.getByRole("button", { name: /show my answer \(1 card\)/i })).toBeTruthy();
  });

  it("people who already had cards before this change never fire first_own_lookup", () => {
    localStorage.setItem("cs.cards", JSON.stringify(["swiggy-hdfc"]));
    localStorage.setItem("cs.onboarded", "true");
    render(<App />);
    const input = screen.getByLabelText(/describe the payment/i);
    fireEvent.change(input, { target: { value: "swiggy 500" } });
    fireEvent.submit(input.closest("form")!);
    expect(sent("lookup")).toHaveLength(1);
    expect(sent("first_own_lookup")).toHaveLength(0);
  });
});
