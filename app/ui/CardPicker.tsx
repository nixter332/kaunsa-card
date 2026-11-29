"use client";
import { useState } from "react";
import { COMMON_CARDS } from "@/lib/popular";
import { CONDITIONS } from "@/lib/types";
import { IconCheck } from "./Icons";
import { ALL_CARDS, cardColors, conditionsOf, load, save, track } from "./store";

type Props = {
  selected: string[];
  onToggle: (id: string) => void;
  met: string[];
  onToggleCondition: (key: string) => void;
  /**
   * First-time picking: the 10 most common cards as chips, and the full list only after a search or "All cards",
   * so picking takes a few taps on one screen. Without it (My cards), the full list as before.
   */
  quick?: boolean;
};

/** Shown first when there's no search, so most people find their cards without scrolling. Our pick, not usage data. */
const POPULAR = COMMON_CARDS;

export function CardPicker({ selected, onToggle, met, onToggleCondition, quick }: Props) {
  const [search, setSearch] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [requestText, setRequestText] = useState("");
  const [requested, setRequested] = useState(false);
  const q = search.trim().toLowerCase();
  const rank = (id: string) => (q || !POPULAR.includes(id) ? POPULAR.length : POPULAR.indexOf(id));
  const list = ALL_CARDS.filter((c) => !q || `${c.name} ${c.issuer} ${c.network} ${c.upi ? "upi rupay" : ""}`.toLowerCase().includes(q)).sort(
    (a, b) => rank(a.id) - rank(b.id) || a.name.localeCompare(b.name),
  );

  function requestCard() {
    const name = requestText.trim();
    if (!name) return;
    save("cs.requests", [...load<{ name: string; ts: number }[]>("cs.requests", []), { name, ts: Date.now() }]);
    track("card_request", { name });
    setRequested(true);
    setRequestText("");
  }

  const chipsOnly = quick && !q && !showAll;
  // In chip mode, conditions ("I have Amazon Prime") for the picked cards sit under the chips.
  const pickedWithConditions = ALL_CARDS.filter((c) => selected.includes(c.id) && conditionsOf(c).length > 0);

  return (
    <div className="picker">
      <input
        className="field search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder={`Search ${ALL_CARDS.length} cards: "sbi", "tata", "upi"`}
        aria-label="Search cards"
      />
      {chipsOnly && (
        <>
          <div className="chips picker-chips" role="group" aria-label="Most common cards">
            {POPULAR.map((id) => {
              const c = ALL_CARDS.find((x) => x.id === id);
              if (!c) return null;
              const on = selected.includes(c.id);
              return (
                <button type="button" key={c.id} className={`chip${on ? " on" : ""}`} aria-pressed={on} onClick={() => onToggle(c.id)}>
                  {on && <IconCheck size={14} />} {c.name}
                </button>
              );
            })}
          </div>
          {selected.filter((id) => !POPULAR.includes(id)).length > 0 && (
            <p className="muted small">
              Also picked: {ALL_CARDS.filter((c) => selected.includes(c.id) && !POPULAR.includes(c.id)).map((c) => c.name).join(", ")}
            </p>
          )}
          {pickedWithConditions.map((c) =>
            conditionsOf(c).map((cond) => {
              const key = `${c.id}:${cond}`;
              return (
                <label key={key} className="condition">
                  <input type="checkbox" checked={met.includes(key)} onChange={() => onToggleCondition(key)} />
                  <span>
                    {c.name}: {CONDITIONS[cond]}
                  </span>
                </label>
              );
            }),
          )}
          <button type="button" className="linkish small" onClick={() => setShowAll(true)}>
            All {ALL_CARDS.length} cards, A to Z
          </button>
        </>
      )}
      {!chipsOnly && (
      <ul className="picker-list">
        {list.map((c, i) => {
          const on = selected.includes(c.id);
          const [a, b] = cardColors(c);
          return (
            <li key={c.id}>
              {!q && i === 0 && <p className="picker-group">Popular</p>}
              {!q && i === POPULAR.length && <p className="picker-group">All cards, A to Z</p>}
              <button type="button" className={`picker-row${on ? " on" : ""}`} aria-pressed={on} onClick={() => onToggle(c.id)}>
                <span className="swatch" style={{ background: `linear-gradient(135deg, ${a}, ${b})` }} aria-hidden="true" />
                <span className="picker-text">
                  <strong>{c.name}</strong>
                  <small>
                    {c.issuer}
                    {c.upi ? ", works on UPI" : ""}
                  </small>
                </span>
                <span className="tick" aria-hidden="true">{on && <IconCheck />}</span>
              </button>
              {on &&
                conditionsOf(c).map((cond) => {
                  const key = `${c.id}:${cond}`;
                  return (
                    <label key={cond} className="condition">
                      <input type="checkbox" checked={met.includes(key)} onChange={() => onToggleCondition(key)} />
                      <span>{CONDITIONS[cond]}</span>
                    </label>
                  );
                })}
            </li>
          );
        })}
        {list.length === 0 && <li className="muted small pad">No card matches “{search}”. Request it below.</li>}
      </ul>
      )}
      <div className="request">
        <p className="request-title">Don&apos;t see your card?</p>
        {requested ? (
          <p className="muted small">Request noted. The most-requested cards get added first.</p>
        ) : (
          <form
            className="row-form"
            onSubmit={(e) => {
              e.preventDefault();
              requestCard();
            }}
          >
            <input className="field" value={requestText} onChange={(e) => setRequestText(e.target.value)} placeholder="Card name, e.g. Axis Atlas" aria-label="Card name" />
            <button className="btn ghost" disabled={!requestText.trim()}>
              Request
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
