"use client";
// First run: one step. Pick your cards (the 10 most common as chips, search for the rest). If the person asked
// something on the first screen ("swiggy 500"), Done answers it with their own cards; otherwise they land on the playbook.
import { CardPicker } from "./CardPicker";

type Props = {
  selected: string[];
  onToggle: (id: string) => void;
  met: string[];
  onToggleCondition: (key: string) => void;
  onDone: () => void;
  /** What they asked on the first screen, answered with their own cards after Done. */
  pendingQuery?: string;
};

export function Onboarding({ selected, onToggle, met, onToggleCondition, onDone, pendingQuery }: Props) {
  const n = selected.length;
  const cards = `${n} ${n === 1 ? "card" : "cards"}`;
  return (
    <div className="onboard">
      <div className="onboard-step">
        <h1 className="title">Which cards do you carry?</h1>
        <p className="muted">
          Tap the ones you have, search for the rest. They stay on this phone.
          {pendingQuery && (
            <>
              {" "}
              Then we&apos;ll answer &ldquo;{pendingQuery}&rdquo; with your cards.
            </>
          )}
        </p>
        <CardPicker selected={selected} onToggle={onToggle} met={met} onToggleCondition={onToggleCondition} quick />
        <div className="onboard-actions sticky">
          <button type="button" className="btn primary wide" disabled={n === 0} onClick={onDone}>
            {n === 0 ? "Pick at least one card" : pendingQuery ? `Show my answer (${cards})` : `Show the best card for each spend (${cards})`}
          </button>
        </div>
      </div>
    </div>
  );
}
